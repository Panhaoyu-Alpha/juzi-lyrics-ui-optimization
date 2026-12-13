// Regenerate with npm ci && npm run build in android-juzi/palette.
// The small sample keeps decoding and quantization off the playback clock.
import {argbFromRgb, CorePalette, hexFromArgb, QuantizerCelebi, Score} from '@material/material-color-utilities';

const orange = 0xfff36b0a;
export function paletteFromCover(image) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 32;
  const context = tile.getContext('2d');
  context.drawImage(image, 0, 0, 32, 32);
  const {data} = context.getImageData(0, 0, 32, 32);
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 224) pixels.push(argbFromRgb(data[i],data[i+1],data[i+2]));
  }
  if (!pixels.length) return {};
  const counts = QuantizerCelebi.quantize(pixels, 32);
  const [seed] = Score.score(counts,{desired:1, fallbackColorARGB:orange});
  if (seed === orange) return {};
  const {a1,a2,a3,n1,n2} = CorePalette.of(seed);
  const tone = (palette, level) => hexFromArgb(palette.tone(level));
  return {
    '--j-accent':tone(a1,80), '--md-on-primary':tone(a1,20),
    '--md-primary-container':tone(a1,30), '--md-on-container':tone(a1,90),
    '--md-skip':tone(a2,80), '--md-on-skip':tone(a2,10),
    '--md-play':tone(a3,80), '--md-on-play':tone(a3,10),
    '--md-tonal':tone(a2,30), '--md-on-tonal':tone(a2,90),
    '--md-secondary':tone(a2,81), '--md-on-secondary':tone(a2,18),
    '--md-light':tone(a1,92), '--md-ambient':tone(a1,38), '--md-glow':tone(a3,32),
    '--md-surface':tone(n1,6), '--md-container':tone(n1,11),
    '--md-high':tone(n1,16), '--md-highest':tone(n1,22),
    '--md-ink':tone(n1,4), '--md-outline':tone(n2,60),
    '--j-muted':tone(n2,80), '--j-border':tone(n2,27), '--j-text':tone(n1,92)
  };
}
