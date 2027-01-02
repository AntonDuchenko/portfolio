import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { camera } from '../camera/camera';
import { GATE_Z } from '../config';
import { look } from '../theme/themes';
import { hareSpot } from './hare';
import { kitBox } from './kitbox';
import { addShadow } from './shadows';
import { surfaceY } from './terrain';

/* 1 April (the theme's `upsideDown`): the visitor comes for the one on the WANTED poster, and by the track
   hangs a notice for the visitor, with the hare that put it up sitting under it. In the margins of medieval
   books hares hunt the hunters (the Smithfield Decretals, their margins painted in London about 1340). */

const PAPER = { w: .54, h: .73 }, PX = 760 / PAPER.h;   // m; canvas pixels to a metre
// from the hare: behind it, further from the track, where no lantern post stands behind it; held upright, a phone
// shows only what is over the hare itself
const AT = { x: camera.aspect < 1 ? .1 : .95, z: -.35, y: .95, turn: -.18, lean: .05 };

function drawNotice(): CanvasTexture {
  const c = document.createElement('canvas'), w = c.width = Math.round(PAPER.w * PX), h = c.height = Math.round(PAPER.h * PX);
  const x = c.getContext('2d')!, mid = w / 2, ink = '#3a2410';
  x.fillStyle = '#d9c391'; x.fillRect(0, 0, w, h);
  x.fillStyle = x.strokeStyle = ink; x.textAlign = 'center';
  const write = (text: string, y: number, font: string, widest: number) => { x.font = `${font} Georgia, 'Times New Roman', serif`; x.fillText(text, mid, y, widest); };
  write('WANTED', 140, 'bold 118px', w - 60);
  write('THE HUNTER', 610, 'bold 74px', w - 60);
  write('reward: 3 carrots', 692, 'bold italic 60px', w - 50);
  x.lineWidth = 6; x.strokeRect(mid - 140, 180, 280, 340);
  // whoever it is, all a hare saw of them was a hat against the moon
  x.beginPath(); x.arc(mid, 320, 62, 0, 7); x.fill();
  x.beginPath(); x.moveTo(mid - 110, 516); x.quadraticCurveTo(mid - 100, 400, mid, 396); x.quadraticCurveTo(mid + 100, 400, mid + 110, 516); x.fill();
  x.beginPath(); x.ellipse(mid, 282, 118, 18, 0, 0, 7); x.fill();
  x.fillRect(mid - 54, 214, 108, 66);
  const t = new CanvasTexture(c); t.colorSpace = 'srgb'; t.anisotropy = 8;
  return t;
}

/** in the facade's group: its post and board merge into that batch */
export function buildNotice(front: Group, startZ: number): void {
  if (!look.upsideDown) return;
  const hare = hareSpot(startZ), x = hare.x + AT.x, z = hare.z + AT.z, wood = { mat: 'MI_WoodTrim', strip: 'dark' } as const;
  const sign = new Group();
  const paper = new Mesh(new PlaneGeometry(PAPER.w, PAPER.h), new MeshStandardMaterial({ map: drawNotice(), roughness: 1 }));
  paper.position.set(0, AT.y, .07);                                                     // 1 cm before the board
  sign.add(kitBox(.07, 1.3, .05, wood, 0, .5, 0),                                       // 15 cm in the ground
    kitBox(PAPER.w + .1, PAPER.h + .1, .04, wood, 0, AT.y, .04), paper);                // its back 5 mm into the post
  sign.position.set(x, surfaceY(x, z), z - GATE_Z); sign.rotation.set(0, AT.turn, AT.lean);
  front.add(sign);
  addShadow({ x, z, rx: .22, k: .5 });
}
