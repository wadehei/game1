/**
 * 抓娃娃机 3D 场景（Three.js 渲染层，逻辑见 useClawGame）
 * 竖长的机柜（顶部招牌 / 大玻璃窗 / 底部奖池）；低多边形柜体 + 纯色材质；pixelRatio ≤ 1.5；
 * 奖品按 id 复用（天然对象池）。奖品是始终朝向镜头的插画图案精灵，图案与 2D 版同一套；
 * 贴图还没生成的那几帧先用低多边形占位体顶着。奖品分前后两排（排别由逻辑层给），后排坐在池尾的台阶上。
 * 相机距离随容器宽高比算到「整柜刚好入镜」，窄屏不会被裁掉两侧。
 */
import { threeRuntime, type ThreeRuntime } from '@/utils/threeRuntime';

type THREE = ThreeRuntime;

import { MAX_PIXEL_RATIO } from '@/composables/use3dGuard';
import { getIconTexture } from '@/utils/gameArt/iconTexture';
import { fitCameraDistance } from '@/utils/fitCamera';

export interface Claw3dPrizeSnapshot {
  id: number;
  x: number; // 0~1 归一化
  /** 0=前排（池底） 1=后排（池尾的台阶上） */
  row: 0 | 1;
  grabbed: boolean;
  /** 奖品的 emoji，图案按它取插画 */
  emoji: string;
}

export interface Claw3dState {
  clawX: number; // 0~1
  dropping: boolean;
  releasing: boolean;
  holding: boolean;
  prizes: Claw3dPrizeSnapshot[];
}

export interface Claw3dOptions {
  container: HTMLElement;
  /** 每帧拉取逻辑层状态 */
  getState: () => Claw3dState;
}

// 机柜逻辑尺寸：竖长柜，接近真正的娃娃机
const CAB_W = 9;
const CAB_D = 5.5;
const CAB_H = 15;
const BEAM_Y = CAB_H - 2.4; // 导轨横梁（爪子吊臂轨道）
const PRIZE_Y = 0.62; // 奖品中心离地高度
const SPRITE_SIZE = 1.75;
// 奖品分前后两排：前排贴着玻璃放在池底，后排坐在池尾的台阶上（见 buildCabinet）——
// 6 个奖品挤在一排会互相压住；后排有台阶托着，前排被抓走后它也不显得悬空
const STEP_H = 0.95; // 台阶面离池底的高度（再矮前排就会挡掉后排的大半个身子）
const STEP_D = 2.5; // 台阶进深
const ROW_Z: [number, number] = [0.95, -0.95]; // 前排 / 后排的深度位置

// 占位体的配色（贴图就绪前的临时样子，按奖品 id 轮换）
const PRIZE_COLORS = [0xf6a5c0, 0xffd97a, 0x9fdcb4, 0x9ac1f0, 0xc9a7eb, 0xffab91];
// 招牌上一排小彩灯
const BULB_COLORS = [0xff8fa3, 0xffd166, 0x8fd694, 0x7cc6fe, 0xc79afe];

// 相机：基本正对机柜，略微俯视
const CAM_FOV = 46;
const CAM_ELEVATION = 5;
const CAM_TARGET = { x: 0, y: CAB_H / 2 - 0.4, z: 0 };
// 必须完整入镜的范围：机柜外沿再留一点余量
const FIT_BOX = { x: CAB_W / 2 + 0.7, yMin: -0.6, yMax: CAB_H + 0.7, z: CAB_D / 2 + 0.7 };

// 一个奖品的渲染体：组原点在奖品中心，底下带一片柔和影子
interface PrizeVisual {
  emoji: string;
  /** 占位体；换成精灵后置空 */
  body: import('three').Mesh | null;
  sprite: import('three').Sprite | null;
  shadow: import('three').Mesh;
}

// 图案精灵的材质按 emoji 缓存（跨场景复用）
const spriteMaterials = new Map<string, import('three').SpriteMaterial>();
const getSpriteMaterial = (THREE: THREE, emoji: string): import('three').SpriteMaterial | null => {
  // 贴图按 emoji 缓存、异步生成：没就绪就先用占位体，下一帧再来问
  const texture = getIconTexture(THREE, emoji);
  if (!texture) return null;
  let material = spriteMaterials.get(emoji);
  if (!material || material.map !== texture) {
    material = new THREE.SpriteMaterial({ map: texture, transparent: true });
    spriteMaterials.set(emoji, material);
  }
  return material;
};

export class ClawMachine3D {
  private scene: import('three').Scene;
  private camera: import('three').PerspectiveCamera;
  private renderer: import('three').WebGLRenderer;
  private container: HTMLElement;
  private getState: () => Claw3dState;
  private animationFrameId: number | null = null;
  private boundHandleResize: () => void;

  private clawGroup: import('three').Group;
  private clawFingers: import('three').Mesh[] = [];
  private prizeMeshes = new Map<number, import('three').Group>();
  private heldMesh: import('three').Group | null = null;
  private heldPrizeId: number | null = null;

  // 占位体与影子共用的几何 / 材质
  private prizeGeos: import('three').BufferGeometry[] = [];
  private prizeMats: import('three').MeshStandardMaterial[] = [];
  private shadowGeo: import('three').CircleGeometry;
  private shadowMat: import('three').MeshBasicMaterial;

  private readonly THREE: THREE;

  constructor(options: Claw3dOptions, THREE: THREE) {
    this.container = options.container;
    this.getState = options.getState;
    this.THREE = THREE;

    this.scene = new THREE.Scene();
    // 场景底色透明：容器上的 CSS 底色透出来，画布边缘不突兀
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 400);
    this.fitCamera();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this.prizeGeos = [
      new THREE.BoxGeometry(0.95, 0.95, 0.95),
      new THREE.SphereGeometry(0.58, 14, 12),
      new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12),
    ];
    this.prizeMats = PRIZE_COLORS.map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
    );
    this.shadowGeo = new THREE.CircleGeometry(0.62, 20);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x8a3a5c,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });

    this.setupLights();
    this.buildCabinet();
    this.clawGroup = this.buildClaw();
    this.scene.add(this.clawGroup);

    this.boundHandleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.boundHandleResize);
  }

  /** 相机距离随容器宽高比重算：整柜刚好入镜，不会被容器边裁掉 */
  private fitCamera(): void {
    const THREE = this.THREE;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width > 0 && height > 0 ? width / height : 1;

    const elev = THREE.MathUtils.degToRad(CAM_ELEVATION);
    // 从注视点指向相机的方向
    const back = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const target = new THREE.Vector3(CAM_TARGET.x, CAM_TARGET.y, CAM_TARGET.z);
    this.camera.position
      .copy(target)
      .addScaledVector(back, fitCameraDistance(THREE, this.camera, target, back, FIT_BOX));
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
  }

  private setupLights(): void {
    const THREE = this.THREE;
    // three 的灯光按物理单位计：环境光强度 1 只贡献约 1/π 的亮度，柜内要亮就不能只给 1
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    // 天光：上面偏白、下面借一点柜内的粉色，柜内不至于发灰
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xf6dfea, 0.8));

    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(5, 16, 9);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 1024;
    dir.shadow.mapSize.height = 1024;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 60;
    dir.shadow.camera.left = -12;
    dir.shadow.camera.right = 12;
    dir.shadow.camera.top = 14;
    dir.shadow.camera.bottom = -14;
    this.scene.add(dir);
  }

  private buildCabinet(): void {
    const THREE = this.THREE;
    const shell = new THREE.MeshStandardMaterial({ color: 0xf58fb5, roughness: 0.6 });
    const inner = new THREE.MeshStandardMaterial({ color: 0xfff6fa, roughness: 0.9 });

    // 左右壁
    const wallGeo = new THREE.BoxGeometry(0.4, CAB_H, CAB_D);
    const left = new THREE.Mesh(wallGeo, shell);
    left.position.set(-CAB_W / 2, CAB_H / 2, 0);
    left.castShadow = true;
    const right = new THREE.Mesh(wallGeo, shell);
    right.position.set(CAB_W / 2, CAB_H / 2, 0);
    right.castShadow = true;
    this.scene.add(left, right);

    // 顶板
    const top = new THREE.Mesh(new THREE.BoxGeometry(CAB_W + 0.4, 0.5, CAB_D), shell);
    top.position.set(0, CAB_H + 0.25, 0);
    this.scene.add(top);

    // 背板
    const back = new THREE.Mesh(new THREE.BoxGeometry(CAB_W, CAB_H, 0.3), inner);
    back.position.set(0, CAB_H / 2, -CAB_D / 2);
    this.scene.add(back);

    // 奖品池底板（粉色绒面）
    const pool = new THREE.Mesh(
      new THREE.BoxGeometry(CAB_W, 0.5, CAB_D),
      new THREE.MeshStandardMaterial({ color: 0xffd5e5, roughness: 0.95 })
    );
    pool.position.set(0, -0.25, 0);
    pool.receiveShadow = true;
    this.scene.add(pool);

    // 池尾的台阶：后排奖品坐在上面
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(CAB_W, STEP_H, STEP_D),
      new THREE.MeshStandardMaterial({ color: 0xffc4da, roughness: 0.95 })
    );
    step.position.set(0, STEP_H / 2, -CAB_D / 2 + STEP_D / 2 + 0.15);
    step.castShadow = true;
    step.receiveShadow = true;
    this.scene.add(step);

    // 前玻璃（透明薄板）：从池底一直到招牌下沿
    const glassH = CAB_H - 1.6;
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(CAB_W, glassH, 0.06),
      new THREE.MeshStandardMaterial({
        color: 0xd9ecf5,
        transparent: true,
        opacity: 0.12,
        roughness: 0.15,
      })
    );
    glass.position.set(0, glassH / 2, CAB_D / 2);
    this.scene.add(glass);

    // 出货口：嵌在池底下方的柜座正面，做成矮扁的深色开口。
    // 不能立在前玻璃上——奖品铺满整个宽度，立起来的方块会把左边的奖品整个挡住
    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.38, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x5c4756, roughness: 0.8 })
    );
    chute.position.set(-2.4, -0.26, CAB_D / 2 + 0.02);
    this.scene.add(chute);

    // 导轨横梁（爪子吊臂轨道）
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(CAB_W - 1, 0.28, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xe0609a, roughness: 0.5 })
    );
    beam.position.set(0, BEAM_Y, 0);
    this.scene.add(beam);

    // 招牌：顶部正面一块亮色灯箱 + 一排小彩灯
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(CAB_W - 0.6, 1.3, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xffd1e3,
        roughness: 0.4,
        emissive: 0xff8fb3,
        emissiveIntensity: 0.25,
      })
    );
    sign.position.set(0, CAB_H - 0.8, CAB_D / 2 + 0.06);
    this.scene.add(sign);
    for (let i = 0; i < BULB_COLORS.length; i += 1) {
      const color = BULB_COLORS[i];
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 12, 10),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55 })
      );
      bulb.position.set((i - (BULB_COLORS.length - 1) / 2) * 1.45, CAB_H - 0.8, CAB_D / 2 + 0.22);
      this.scene.add(bulb);
    }
  }

  private buildClaw(): import('three').Group {
    const THREE = this.THREE;
    const group = new THREE.Group();

    // 吊杆
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x8a93a6, roughness: 0.4, metalness: 0.4 })
    );
    rod.position.y = 1.1;
    group.add(rod);

    // 爪头
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xe8447f, roughness: 0.4 })
    );
    head.castShadow = true;
    group.add(head);

    // 三根爪指（绕头均布，收拢=向内转）
    const fingerGeo = new THREE.BoxGeometry(0.16, 1.1, 0.1);
    const fingerMat = new THREE.MeshStandardMaterial({ color: 0xc2416e, roughness: 0.5 });
    for (let i = 0; i < 3; i += 1) {
      const finger = new THREE.Mesh(fingerGeo, fingerMat);
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 3) * Math.PI * 2;
      finger.position.set(0.34, -0.62, 0);
      finger.rotation.z = 0.42;
      finger.castShadow = true;
      pivot.add(finger);
      group.add(pivot);
      this.clawFingers.push(finger);
    }

    group.position.set(0, BEAM_Y, 0);
    return group;
  }

  // clawX(0~1) → 场景 x（留出边距）
  private normToX(norm: number): number {
    return (norm - 0.5) * (CAB_W - 1.6);
  }

  private makePrize(id: number, emoji: string, row: 0 | 1): import('three').Group {
    const THREE = this.THREE;
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      this.prizeGeos[id % this.prizeGeos.length],
      this.prizeMats[id % this.prizeMats.length]
    );
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 精灵不参与光照和阴影：影子另画一片贴在奖品脚下（后排的落在台阶面上）
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -PRIZE_Y + 0.02;
    group.add(shadow);

    group.position.set(0, PRIZE_Y + row * STEP_H, ROW_Z[row]);
    group.userData = { emoji, body, sprite: null, shadow } satisfies PrizeVisual;
    return group;
  }

  /** 贴图就绪后，把占位体换成插画图案精灵（没有插画的 emoji 一直用占位体） */
  private ensureSprite(group: import('three').Group): void {
    const data = group.userData as PrizeVisual;
    if (data.sprite || !data.body) return;
    const material = getSpriteMaterial(this.THREE, data.emoji);
    if (!material) return;
    const sprite = new this.THREE.Sprite(material);
    sprite.scale.set(SPRITE_SIZE, SPRITE_SIZE, 1);
    sprite.position.y = 0.08;
    group.remove(data.body);
    group.add(sprite);
    data.body = null;
    data.sprite = sprite;
  }

  /** 每帧同步逻辑状态到场景。dt 单位秒；趋近系数按 60fps 标定，换算后与帧率无关 */
  private sync(dt: number): void {
    const state = this.getState();
    // 把「每帧趋近 f」换算成「这一帧趋近多少」：1 / 60 秒一帧时恰好就是 f
    const step = (f: number): number => 1 - Math.pow(1 - f, dt * 60);

    // 爪子位置：巡航 + 下爪/收爪
    const idleY = BEAM_Y;
    const dropY = 2.1;
    const targetY = state.dropping && !state.releasing ? dropY : idleY;
    this.clawGroup.position.x +=
      (this.normToX(state.clawX) - this.clawGroup.position.x) * step(0.35);
    this.clawGroup.position.y +=
      (targetY - this.clawGroup.position.y) * step(state.dropping ? 0.16 : 0.1);

    // 爪指开合：下爪张开，抓到收拢
    const fingerTarget = state.holding ? 0.08 : state.dropping && !state.releasing ? 0.62 : 0.42;
    for (const finger of this.clawFingers) {
      finger.rotation.z += (fingerTarget - finger.rotation.z) * step(0.18);
    }

    // 抓住的奖品：复用池子里它的渲染体（图案与实际奖品一致），挂到爪心
    if (state.holding && !this.heldMesh) {
      for (const prize of state.prizes) {
        const mesh = prize.grabbed ? this.prizeMeshes.get(prize.id) : undefined;
        if (mesh) {
          this.prizeMeshes.delete(prize.id);
          this.heldMesh = mesh;
          this.heldPrizeId = prize.id;
          (mesh.userData as PrizeVisual).shadow.visible = false; // 离地了，影子收起
          break;
        }
      }
    }
    if (this.heldMesh) {
      if (state.holding) {
        this.heldMesh.position.set(this.clawGroup.position.x, this.clawGroup.position.y - 1.15, 0);
      } else {
        // 松爪：掉进出货口方向
        const mesh = this.heldMesh;
        this.heldMesh = null;
        this.heldPrizeId = null;
        // 精灵的朝向只认材质上的 rotation，下落打转要转在它自己的一份材质副本上
        const sprite = (mesh.userData as PrizeVisual).sprite;
        const spin = sprite ? (sprite.material as import('three').SpriteMaterial).clone() : null;
        if (sprite && spin) sprite.material = spin;
        let lastTs = 0;
        const fall = (ts: number): void => {
          const delta = lastTs === 0 ? 1 / 60 : Math.min((ts - lastTs) / 1000, 0.1);
          lastTs = ts;
          // 步长按 60fps 标定，乘上 delta × 60 后与帧率无关
          mesh.position.y -= 0.55 * delta * 60;
          mesh.position.x += (-2.4 - mesh.position.x) * (1 - Math.pow(1 - 0.12, delta * 60));
          mesh.rotation.z += 0.12 * delta * 60;
          if (spin) spin.rotation += 0.12 * delta * 60;
          if (mesh.position.y > 0.75) {
            requestAnimationFrame(fall);
          } else {
            this.scene.remove(mesh);
            spin?.dispose();
          }
        };
        requestAnimationFrame(fall);
      }
    }

    // 奖品池同步：按 id 建模/移动/移除（抓走的已提升为爪上持物，池内跳过）
    const alive = new Set<number>();
    for (const prize of state.prizes) {
      alive.add(prize.id);
      if (prize.id === this.heldPrizeId) {
        continue;
      }
      let mesh = this.prizeMeshes.get(prize.id);
      if (!mesh) {
        mesh = this.makePrize(prize.id, prize.emoji, prize.row);
        mesh.position.x = this.normToX(prize.x);
        this.scene.add(mesh);
        this.prizeMeshes.set(prize.id, mesh);
      }
      this.ensureSprite(mesh);
      const targetX = this.normToX(prize.x);
      mesh.position.x += (targetX - mesh.position.x) * step(0.2);
      if (prize.grabbed) {
        mesh.scale.multiplyScalar(Math.pow(0.82, dt * 60));
        if (mesh.scale.x < 0.08) {
          this.disposeMesh(prize.id, mesh);
          alive.delete(prize.id);
        }
      }
    }
    for (const [id, mesh] of this.prizeMeshes) {
      if (!alive.has(id)) {
        this.disposeMesh(id, mesh);
      }
    }
  }

  // 占位体与影子的几何/材质由全场共用，离场只摘不释放；统一在 dispose 里释放
  private disposeMesh(id: number, mesh: import('three').Group): void {
    this.scene.remove(mesh);
    this.prizeMeshes.delete(id);
  }

  startRenderLoop(): void {
    let lastTs = 0;
    const animate = (ts: number): void => {
      this.animationFrameId = requestAnimationFrame(animate);
      // 这里只有缓动没有物理，步长上限放到 0.1 秒：掉到 10fps 也能跟上逻辑层的下爪节奏
      const dt = lastTs === 0 ? 1 / 60 : Math.min((ts - lastTs) / 1000, 0.1);
      lastTs = ts;
      this.sync(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.animationFrameId = requestAnimationFrame(animate);
  }

  stopRenderLoop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private handleResize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.fitCamera();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    this.stopRenderLoop();
    window.removeEventListener('resize', this.boundHandleResize);
    this.scene.traverse((object) => {
      if (object instanceof this.THREE.Mesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) {
          object.material.forEach((m) => m.dispose());
        } else {
          object.material.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export async function createClawMachine3D(options: Claw3dOptions): Promise<ClawMachine3D> {
  const THREE = threeRuntime;
  return new ClawMachine3D(options, THREE);
}
