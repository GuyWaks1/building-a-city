"""Trains the card model: given a cut-out of one place in a photo, which of the 15 cards is it
(14 sites and the main road), or no card at all.

A small open image model (MobileNetV3, already trained on everyday photos) is taught our cards from
  - real cut-outs from the photos in photos/ (training/boxes.mjs writes where each card is),
  - made-up cards: the card pictures in public/cards, put on the floor of the real photos, with
    shine like laminated cards, pale ink, blur, small size and different light,
  - places that are no card: bare floor, paper, the space between cards.
Some photos are never used for training (TEST below): the honest score is on those.

Usage (from the repo root):  <python> training/train.py [--epochs N] [--test a,b,c] [--out name]
  smaller and faster: CARD_ARCH=mobilenet_v3_small CARD_SIZE=160 <python> training/train.py ...
Writes training/out/<name>.pt and .onnx, and prints the scores.
"""
import argparse, json, math, os, random, time
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
import torch, torch.nn as nn, torchvision

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IDS = ['mall', 'sarah', 'kindergarten', 'field', 'school', 'train', 'pistuk', 'cityHall', 'synagogue',
       'park', 'beach', 'police', 'grocery', 'bus', 'road']
NONE = len(IDS)  # the 16th answer: no card here
# the model sees each place as SIZE x SIZE; ARCH: mobilenet_v3_large or mobilenet_v3_small (faster)
# (set by environment, so the data-making workers see them too)
SIZE = int(os.environ.get('CARD_SIZE', 192))
ARCH = os.environ.get('CARD_ARCH', 'mobilenet_v3_large')
TEST = ['real-4.jpg', 'real-11.jpg', 'real-14.jpg', 'real-17.jpg', 'real-21.jpg', 'real-22.jpg']
MEAN, STD = np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225])


def cut(img, cx, cy, w, h, angle=0.0, out=SIZE):
    """The box (centre, size, turn in radians) cut out of img and squeezed to out x out."""
    co, si = math.cos(angle), math.sin(angle)
    # output pixel (u, v) -> photo (x, y): x = a u + b v + c, y = d u + e v + f
    a, b = co * w / out, -si * h / out
    d, e = si * w / out, co * h / out
    c = cx - a * out / 2 - b * out / 2
    f = cy - d * out / 2 - e * out / 2
    return img.transform((out, out), Image.AFFINE, (a, b, c, d, e, f), resample=Image.BILINEAR, fillcolor=(128, 128, 128))


# The photos shrunk to 800 px (as the app reads them) two ways: by training/boxes.mjs ('node') and by
# the browser itself, as on the phone ('browser': raw RGBA saved from the app's own loadImageData).
# The two look the same but differ in fine detail; the model learns from both.
WAYS = ['node', 'browser']


def browser_file(name):
    d = os.path.join(ROOT, 'training/data/browser')
    base = name[:-4] + '.'
    for f in os.listdir(d) if os.path.isdir(d) else []:
        if f.startswith(base) and f.endswith('.rgba'):
            return os.path.join(d, f)
    return None


def photo_exists(name, way):
    return way == 'node' or browser_file(name) is not None


def load_photo(name, way='node'):
    if way == 'node':
        return Image.open(os.path.join(ROOT, 'training/data/photos', name)).convert('RGB')
    f = browser_file(name)
    w, h = map(int, f.rsplit('.', 2)[1].split('x'))
    return Image.frombuffer('RGBA', (w, h), open(f, 'rb').read(), 'raw', 'RGBA', 0, 1).convert('RGB')


def to_tensor(im):
    x = (np.asarray(im, dtype=np.float32) / 255.0 - MEAN) / STD
    return torch.from_numpy(x.transpose(2, 0, 1).astype(np.float32))


# ---- the ways a printed card looks different in a photo ----

def shine(im, rnd):
    """Reflected light on a laminated card: one or two soft white patches, crinkled."""
    W, H = im.size
    a = np.asarray(im, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    m = np.zeros((H, W), np.float32)
    for _ in range(rnd.choice([1, 1, 2])):
        fx, fy = rnd.uniform(0, W), rnd.uniform(0, H)
        rx, ry = rnd.uniform(0.2, 0.8) * W, rnd.uniform(0.15, 0.7) * H
        m = np.maximum(m, np.clip(1 - ((xx - fx) / rx) ** 2 - ((yy - fy) / ry) ** 2, 0, 1))
    small = rnd.randint(8, 40)
    crinkle = np.asarray(Image.fromarray((np.random.RandomState(rnd.randint(0, 1 << 30)).rand(small, small) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
    k = np.clip(m * (0.4 + 0.9 * crinkle) * rnd.uniform(0.5, 1.0), 0, 0.97)[..., None]
    return Image.fromarray(np.clip(a + (250 - a) * k, 0, 255).astype(np.uint8))


def pale(im, rnd):
    a = np.asarray(im, dtype=np.float32)
    f = rnd.uniform(0.25, 0.8)
    return Image.fromarray(np.clip(255 - (255 - a) * f, 0, 255).astype(np.uint8))


def photo_look(im, rnd):
    """Light, colour, sharpness and size as in a phone photo shrunk to 800 px."""
    im = ImageEnhance.Brightness(im).enhance(rnd.uniform(0.65, 1.3))
    im = ImageEnhance.Contrast(im).enhance(rnd.uniform(0.6, 1.3))
    im = ImageEnhance.Color(im).enhance(rnd.uniform(0.6, 1.3))
    a = np.asarray(im, dtype=np.float32) * np.array([rnd.uniform(0.9, 1.1) for _ in range(3)])
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    # a card is only 50-120 px across in the photo
    s = rnd.uniform(0.25, 0.65)
    im = im.resize((max(8, int(im.width * s)), max(8, int(im.height * s))), Image.BILINEAR).resize(im.size, Image.BILINEAR)
    if rnd.random() < 0.3:
        im = im.filter(ImageFilter.GaussianBlur(rnd.uniform(0.3, 1.5)))
    a = np.asarray(im, dtype=np.float32) + np.random.RandomState(rnd.randint(0, 1 << 30)).normal(0, rnd.uniform(0, 6), (im.height, im.width, 3))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


class Data(torch.utils.data.Dataset):
    """Each item is made fresh (so every epoch sees new versions); n items per epoch."""

    def __init__(self, boxes, photos, n, real_share=0.35, none_share=0.15, seed=0):
        self.boxes, self.photos, self.n = boxes, photos, n
        self.real_share, self.none_share, self.seed = real_share, none_share, seed
        self.pics = {i: Image.open(os.path.join(ROOT, 'public/cards', i + '.jpg')).convert('RGB') for i in IDS}
        self.imgs = {}
        self.epoch = 0

    def __len__(self):
        return self.n

    def img(self, name, rnd=None):
        """The photo shrunk to 800 px, one of the two ways (see load_photo), picked at random."""
        if name not in self.imgs:
            self.imgs[name] = [load_photo(name, way) for way in WAYS if photo_exists(name, way)]
        ims = self.imgs[name]
        return ims[rnd.randrange(len(ims))] if rnd else ims[0]

    def floor(self, rnd, size):
        """A piece of floor (or paper) from a training photo, away from every card."""
        for _ in range(50):
            name = rnd.choice(self.photos)
            B, im = self.boxes[name], self.img(name, rnd)
            t = B['typical']
            x, y = rnd.uniform(0, B['width']), rnd.uniform(0, B['height'])
            if all(math.hypot(x - c['cx'], y - c['cy']) > 0.75 * t for c in B['cards']):
                return cut(im, x, y, t * 1.3, t, rnd.uniform(-0.3, 0.3), size)
        return Image.new('RGB', (size, size), (200, 190, 175))

    def made_up(self, rnd, k):
        """Card k on the floor, maybe with neighbours, turned, shiny, pale; cut out like the app does."""
        pic = self.pics[IDS[k]]
        cw = 200
        ch = int(cw * pic.height / pic.width)
        card = pic.resize((cw, ch), Image.BILINEAR)
        if rnd.random() < 0.6:  # the white edge of a printed card
            e = rnd.randint(2, 7)
            edged = Image.new('RGB', (cw + 2 * e, ch + 2 * e), (245, 245, 240))
            edged.paste(card, (e, e))
            card = edged
        if rnd.random() < 0.25:
            card = pale(card, rnd)
        if rnd.random() < 0.6:
            card = shine(card, rnd)
        S = 480
        scene = self.floor(rnd, S)
        # neighbours: other cards just beside this one (cards lie side by side in a city)
        for _ in range(rnd.choice([0, 1, 2, 3])):
            o = self.pics[rnd.choice(IDS)].resize((cw, ch), Image.BILINEAR)
            dx, dy = rnd.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
            gap = rnd.uniform(1.0, 1.15)
            scene.paste(o, (int(S / 2 - cw / 2 + dx * cw * gap), int(S / 2 - ch / 2 + dy * ch * gap)))
        scene.paste(card, (int(S / 2 - card.width / 2), int(S / 2 - card.height / 2)))
        # cut the card out with the small mistakes the app's box makes, turned any way
        turn = rnd.choice([0, 0, 0, math.pi, math.pi / 2, -math.pi / 2]) + rnd.gauss(0, 0.12)
        w, h = card.width * rnd.uniform(0.85, 1.12), card.height * rnd.uniform(0.85, 1.12)
        if abs(math.sin(turn)) > 0.7:
            w, h = h, w
        cx, cy = S / 2 + rnd.gauss(0, 0.06) * cw, S / 2 + rnd.gauss(0, 0.06) * ch
        return photo_look(cut(scene, cx, cy, w, h, turn), rnd)

    def real(self, rnd):
        name = rnd.choice(self.photos)
        B = self.boxes[name]
        c = rnd.choice(B['cards'])
        k = IDS.index(c['id'])
        w, h = c['w'] * rnd.uniform(0.88, 1.12), c['h'] * rnd.uniform(0.88, 1.12)
        turn = c['tilt'] + rnd.gauss(0, 0.08) + rnd.choice([0, 0, math.pi])
        im = cut(self.img(name, rnd), c['cx'] + rnd.gauss(0, 0.05) * c['w'], c['cy'] + rnd.gauss(0, 0.05) * c['h'], w, h, turn)
        if rnd.random() < 0.3:
            im = shine(im, rnd)
        im = ImageEnhance.Brightness(im).enhance(rnd.uniform(0.8, 1.2))
        if rnd.random() < 0.4:  # a little less sharp than this photo (other phones, other shrinking)
            f = rnd.uniform(0.55, 0.9)
            im = im.resize((int(SIZE * f), int(SIZE * f)), rnd.choice([Image.BILINEAR, Image.BOX, Image.LANCZOS])).resize((SIZE, SIZE), Image.BILINEAR)
        return im, k

    def nothing(self, rnd):
        """No card: floor or paper, or a box between two cards (half of each)."""
        name = rnd.choice(self.photos)
        B = self.boxes[name]
        cs = B['cards']
        if rnd.random() < 0.5 and len(cs) > 1:
            a, b = rnd.sample(cs, 2)
            if math.hypot(a['cx'] - b['cx'], a['cy'] - b['cy']) < 1.6 * B['typical']:
                t = B['typical']
                return cut(self.img(name, rnd), (a['cx'] + b['cx']) / 2, (a['cy'] + b['cy']) / 2, t * 1.25, t * 0.8, rnd.uniform(-0.2, 0.2))
        return photo_look(self.floor(rnd, SIZE), rnd)

    def __getitem__(self, i):
        rnd = random.Random(hash((self.seed, self.epoch, i)))
        r = rnd.random()
        if r < self.none_share:
            im, k = self.nothing(rnd), NONE
        elif r < self.none_share + self.real_share and self.photos:
            im, k = self.real(rnd)
        else:
            k = rnd.randrange(len(IDS))
            im = self.made_up(rnd, k)
        return to_tensor(im.convert('RGB')), k


def make_model():
    m = torchvision.models.mobilenet_v3_large(weights='IMAGENET1K_V2') if ARCH == 'mobilenet_v3_large'         else torchvision.models.mobilenet_v3_small(weights='IMAGENET1K_V1')
    m.classifier[3] = nn.Linear(m.classifier[3].in_features, NONE + 1)
    return m


@torch.no_grad()
def evaluate(model, boxes, names, dev, way='node'):
    """Each card of the given photos, cut at the app's box: how many does the model name right?
    Also: the app's own naming of the same cards, and the model only deciding the app's unsure ones,
    and the model with one place per card (best answers first)."""
    model.eval()
    res = {'model': 0, 'app': 0, 'model_unsure_only': 0, 'model_one_each': 0, 'n': 0}
    wrong = []
    for name in names:
        B = boxes[name]
        im = load_photo(name, way)
        xs = []
        for c in B['cards']:
            for turn in (0, math.pi):  # the right way up and upside down, averaged
                xs.append(to_tensor(cut(im, c['cx'], c['cy'], c['w'], c['h'], c['tilt'] + turn)))
        p = torch.softmax(model(torch.stack(xs).to(dev)), 1).cpu().numpy()
        p = (p[0::2] + p[1::2]) / 2
        # one place per card: highest probability first
        one = [None] * len(B['cards'])
        used = set()
        for flat in np.argsort(-p[:, :NONE], axis=None):
            j, k = divmod(int(flat), NONE)
            if one[j] is None and k not in used:
                one[j] = k
                used.add(k)
        for j, c in enumerate(B['cards']):
            k = int(p[j].argmax())
            mine = IDS[k] if k < NONE else None
            res['n'] += 1
            res['model'] += mine == c['id']
            res['app'] += c['app'] == c['id']
            res['model_unsure_only'] += (c['app'] if c['appSure'] else mine) == c['id']
            res['model_one_each'] += IDS[one[j]] == c['id']
            if mine != c['id']:
                wrong.append(f"{name}:{c['id']}->{mine}({p[j].max():.2f}){' [app right]' if c['app'] == c['id'] else ''}")
    return res, wrong


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--epochs', type=int, default=14)
    ap.add_argument('--per-epoch', type=int, default=8000)
    ap.add_argument('--test', default=','.join(TEST))
    ap.add_argument('--out', default='cards')
    ap.add_argument('--workers', type=int, default=8)
    args = ap.parse_args()
    torch.manual_seed(0)
    random.seed(0)
    boxes = json.load(open(os.path.join(ROOT, 'training/data/boxes.json'), encoding='utf-8'))
    test = [t for t in args.test.split(',') if t]
    train = [n for n in boxes if n not in test]
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    print(f'train photos {len(train)}, test photos {len(test)}, device {dev}, {ARCH} at {SIZE} px')
    data = Data(boxes, train, args.per_epoch)
    model = make_model().to(dev)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)
    steps = args.epochs * math.ceil(args.per_epoch / 64)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=1e-3, total_steps=steps, pct_start=0.15)
    lossf = nn.CrossEntropyLoss(label_smoothing=0.05)
    for ep in range(args.epochs):
        data.epoch = ep
        loader = torch.utils.data.DataLoader(data, batch_size=64, shuffle=True, num_workers=args.workers, persistent_workers=False)
        model.train()
        t0, tot, ok, cnt = time.time(), 0.0, 0, 0
        for x, y in loader:
            x, y = x.to(dev), y.to(dev)
            out = model(x)
            loss = lossf(out, y)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tot += loss.item() * len(y)
            ok += (out.argmax(1) == y).sum().item()
            cnt += len(y)
        r, _ = evaluate(model, boxes, test, dev)
        rb, _ = evaluate(model, boxes, test, dev, 'browser')
        print(f"epoch {ep + 1}: loss {tot / cnt:.3f} train-acc {ok / cnt:.3f} | TEST model {r['model']}/{r['n']} "
              f"one-each {r['model_one_each']} app {r['app']} | browser-shrunk {rb['model']}  ({time.time() - t0:.0f}s)", flush=True)
    os.makedirs(os.path.join(ROOT, 'training/out'), exist_ok=True)
    torch.save(model.state_dict(), os.path.join(ROOT, f'training/out/{args.out}.pt'))
    r, wrong = evaluate(model, boxes, test, dev)
    print('TEST', r)
    print('\n'.join(wrong))
    rt, _ = evaluate(model, boxes, train, dev)
    print('TRAIN photos (seen in training)', rt)
    model.eval().cpu()
    torch.onnx.export(model, torch.zeros(1, 3, SIZE, SIZE), os.path.join(ROOT, f'training/out/{args.out}.onnx'),
                      input_names=['image'], output_names=['scores'], dynamic_axes={'image': {0: 'n'}, 'scores': {0: 'n'}}, opset_version=17)
    print('saved', args.out)


if __name__ == '__main__':
    main()
