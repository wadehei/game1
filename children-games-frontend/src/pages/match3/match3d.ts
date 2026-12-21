/**
 * 消消乐 3D 棋盘（Three.js 渲染层，逻辑见 useMatch3Engine）
 * 方块按 cell.id 复用（对象池）；低多边形纯色；pixelRatio ≤ 1.5
 * 视觉约定：kind → 颜色 + 形状 + 顶面图案三重区分；图案与 2D 版用同一套插画，
 * 孩子在 2D / 3D 之间切换时认得出是同一种方块。
 * 相机距离按容器宽高比算到「整盘刚好入镜」——竖屏容器窄，写死距离会把左右两列裁掉；
 * 俯角随容器的「竖」程度自适应，场景铺满舞台后盘面在纵向尽量多占高度。
 */
import { threeRuntime, type ThreeRuntime } from '@/utils/threeRuntime';

type THREE = ThreeRuntime;

import { MAX_PIXEL_RATIO } from '@/composables/use3dGuard';
import { getIconTexture } from '@/utils/gameArt/iconTexture';
import { fitCameraDistance } from '@/utils/fitCamera';

export interface Match3dCellSnapshot {
  id: number;
  r: number;
  c: number;
  kind: number;
  clearing?: boolean;
  popin?: boolean;
}

export interface Match3dState {
  cells: Match3dCellSnapshot[];
  selected: { r: number; c: number } | null;
}

export interface Match3dOptions {
  container: HTMLElement;
  /** 每帧拉取棋盘快照 */
  getState: () => Match3dState;
  /** 点击格子（由拾取转换成 r/c） */
  onTapCell: (r: number, c: number) => void;
  /** 当前关的主题（每种 kind 一个 emoji），方块顶面的图案按它取插画 */
  getTheme?: () => string[];
}

const ROWS = 8;
const COLS = 8;
const CELL = 1; // 格距
const CELL_Y = 0.28; // 方块半高（顶面高度）

// 6 种 kind：明快的儿童色
const KIND_COLORS = [0xff7a8a, 0xffa94d, 0xffd93d, 0x6cd96c, 0x38c6c0, 0x5b9dff];

// 三种体形（都是平顶，好贴图案）：方块 / 六棱柱 / 圆柱；贴纸尺寸与顶面高度随之
const STICKER = [
  { size: 0.72, y: 0.258 },
  { size: 0.62, y: 0.268 },
  { size: 0.66, y: 0.268 },
];

const buildGeometry = (THREE: THREE, shape: number): import('three').BufferGeometry => {
  if (shape === 0) return new THREE.BoxGeometry(0.86, 0.5, 0.86);
  if (shape === 1) return new THREE.CylinderGeometry(0.49, 0.49, 0.52, 6);
  return new THREE.CylinderGeometry(0.46, 0.46, 0.52, 20);
};

// 相机：距离随容器宽高比算到「整盘刚好入镜」；俯角随容器的「竖」程度在 42°~56° 间自适应——
// 方盘在竖屏里只受宽度约束，加大俯角能让盘面在纵向多占近两成高度；
// 近方形与横屏容器仍用 42°（斜看立体感最强，横屏下也更省高度）
const CAM_FOV = 46;
const CAM_ELEVATION = 42;
const CAM_ELEVATION_TALL = 56;
// 容器宽高比降到这个值（约手机竖屏的舞台）就用满俯角
const CAM_TALL_ASPECT = 0.55;
const CAM_TARGET = { x: 0, y: 0, z: 0.2 };
// 托盘边沿的半宽（底座 9.3 的一半）
const RIM_HALF = 4.65;
// 必须完整入镜的范围：托盘边沿再留一点余量，盘尽量占满容器宽
const FIT_BOX = {
  x: RIM_HALF + 0.12,
  yMin: -0.9,
  yMax: 1.2,
  z: RIM_HALF + 0.12,
};

/** 俯角（弧度）：容器越竖视线越陡 */
function cameraElevation(THREE: THREE, aspect: number): number {
  const tallness = Math.min(1, Math.max(0, (1 - aspect) / (1 - CAM_TALL_ASPECT)));
  const degrees = CAM_ELEVATION + (CAM_ELEVATION_TALL - CAM_ELEVATION) * tallness;
  return THREE.MathUtils.degToRad(degrees);
}

export class Match3Board3D {
  private scene: import('three').Scene;
  private camera: import('three').PerspectiveCamera;
  private renderer: import('three').WebGLRenderer;
  private raycaster: import('three').Raycaster;
  private container: HTMLElement;
  private onTapCell: (r: number, c: number) => void;
  private getState: () => Match3dState;
  private getTheme: (() => string[]) | null = null;
  private animationFrameId: number | null = null;
  private boundHandleResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private resizeObserver: ResizeObserver | null = null;

  private cellGroup: import('three').Group;
  private cellMeshes = new Map<number, import('three').Mesh>();
  private debris: {
    mesh: import('three').Mesh;
    vx: number;
    vy: number;
    vz: number;
    life: number;
  }[] = [];

  /** 每种 kind 的顶面图案材质，以及它是给哪个 emoji 做的（换主题时据此重做） */
  private stickerMats: Array<import('three').MeshBasicMaterial | null> = [];
  private stickerEmoji: string[] = [];
  private stickerGeos: import('three').PlaneGeometry[] = [];

  private readonly THREE: THREE;

  constructor(options: Match3dOptions, THREE: THREE) {
    this.container = options.container;
    this.getState = options.getState;
    this.onTapCell = options.onTapCell;
    this.getTheme = options.getTheme ?? null;
    this.THREE = THREE;

    this.scene = new THREE.Scene();
    // 场景底色透明：容器上的 CSS 底纹（奶糖色渐变 + 光斑）透出来
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 160);
    this.fitCamera();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this.raycaster = new THREE.Raycaster();

    this.stickerGeos = STICKER.map((s) => new THREE.PlaneGeometry(s.size, s.size));

    this.setupLights();
    this.buildBase();

    this.cellGroup = new THREE.Group();
    this.scene.add(this.cellGroup);

    this.boundHandleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.boundHandleResize);
    // 容器自身尺寸变化（横竖屏切换、首帧还是 0×0 之后才有尺寸）也要重新取景
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.boundHandleResize);
      this.resizeObserver.observe(this.container);
    }

    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
  }

  /** 相机随容器宽高比重算：整盘刚好入镜不被裁掉，越竖的容器俯角越大 */
  private fitCamera(): void {
    const THREE = this.THREE;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width > 0 && height > 0 ? width / height : 1;

    const elev = cameraElevation(THREE, this.camera.aspect);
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
    // three 的灯光按物理单位计：环境光强度 1 只贡献约 1/π 的亮度，明快的儿童场景要给到 1 上下
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    // 天光：上面偏暖白、下面借一点地面的暖色，方块侧面不至于死黑
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd9b98c, 0.6));

    const dir = new THREE.DirectionalLight(0xffffff, 1.4);
    dir.position.set(5, 12, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 1024;
    dir.shadow.mapSize.height = 1024;
    // 阴影相机默认只覆盖 ±5，放到能罩住整张托盘
    dir.shadow.camera.left = -8;
    dir.shadow.camera.right = 8;
    dir.shadow.camera.top = 8;
    dir.shadow.camera.bottom = -8;
    this.scene.add(dir);
  }

  private buildBase(): void {
    const THREE = this.THREE;
    // 棋盘底板：微微外扩的托盘
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(COLS * CELL + 0.9, 0.5, ROWS * CELL + 0.9),
      new THREE.MeshStandardMaterial({ color: 0xfff3df, roughness: 0.85 })
    );
    board.position.y = -0.25;
    board.receiveShadow = true;
    this.scene.add(board);

    // 底座边沿
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(COLS * CELL + 1.3, 0.34, ROWS * CELL + 1.3),
      new THREE.MeshStandardMaterial({ color: 0xe0a86a, roughness: 0.7 })
    );
    rim.position.y = -0.6;
    this.scene.add(rim);
  }

  // r,c → 场景坐标（棋盘居中）
  private gridPos(r: number, c: number): { x: number; z: number } {
    return { x: (c - (COLS - 1) / 2) * CELL, z: (r - (ROWS - 1) / 2) * CELL };
  }

  /** 主题里的 emoji 一旦有了贴图，就给对应 kind 备好图案材质并补到现有方块上 */
  private ensureStickers(): void {
    const theme = this.getTheme?.() ?? [];
    let changed = false;
    theme.forEach((emoji, kind) => {
      if (this.stickerEmoji[kind] === emoji) return;
      // 贴图按 emoji 缓存、异步生成：没就绪就先不贴，下一帧再来问
      const texture = getIconTexture(this.THREE, emoji);
      if (!texture) return;
      this.stickerMats[kind]?.dispose();
      this.stickerMats[kind] = new this.THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      this.stickerEmoji[kind] = emoji;
      changed = true;
    });
    if (!changed) return;
    for (const mesh of this.cellMeshes.values()) {
      this.attachSticker(mesh, mesh.userData.kind as number);
    }
  }

  /** 方块顶面平放一张图案（随方块一起移动/缩放）；没有图案材质就先不贴 */
  private attachSticker(mesh: import('three').Mesh, kind: number): void {
    const shape = kind % 3;
    const mat = this.stickerMats[kind];
    let sticker = mesh.userData.sticker as import('three').Mesh | undefined;
    if (!mat) {
      if (sticker) sticker.visible = false;
      return;
    }
    if (!sticker) {
      sticker = new this.THREE.Mesh(this.stickerGeos[shape], mat);
      sticker.rotation.x = -Math.PI / 2;
      mesh.add(sticker);
      mesh.userData.sticker = sticker;
    }
    sticker.geometry = this.stickerGeos[shape];
    sticker.material = mat;
    sticker.position.y = STICKER[shape].y;
    sticker.visible = true;
  }

  private makeCellMesh(kind: number): import('three').Mesh {
    const THREE = this.THREE;
    const color = KIND_COLORS[kind % KIND_COLORS.length];
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.45,
      emissive: color,
      emissiveIntensity: 0,
    });
    const shape = kind % 3;
    const mesh = new THREE.Mesh(buildGeometry(THREE, shape), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.kind = kind;
    mesh.userData.shape = shape;
    mesh.userData.bursting = false;
    this.attachSticker(mesh, kind);
    return mesh;
  }

  /** 每帧同步棋盘状态 */
  private sync(dt: number): void {
    this.ensureStickers();
    const state = this.getState();
    const alive = new Set<number>();

    for (const cell of state.cells) {
      alive.add(cell.id);
      let mesh = this.cellMeshes.get(cell.id);
      if (!mesh) {
        mesh = this.makeCellMesh(cell.kind);
        const pos = this.gridPos(cell.r, cell.c);
        mesh.position.set(pos.x, CELL_Y + 3.2, pos.z); // 新块从上方落入
        mesh.userData.rc = { r: cell.r, c: cell.c };
        this.cellGroup.add(mesh);
        this.cellMeshes.set(cell.id, mesh);
      }

      // kind 变化（交换/洗牌在原格上换种类）：换色换形换图案
      if (mesh.userData.kind !== cell.kind) {
        this.rekindMesh(mesh, cell.kind);
      }
      mesh.userData.rc = { r: cell.r, c: cell.c };

      const pos = this.gridPos(cell.r, cell.c);
      const selected =
        !!state.selected && state.selected.r === cell.r && state.selected.c === cell.c;
      // 与选中块相邻的块轻微提亮（提示可交换对象，与 2D 版 .neighbor 一致）
      const neighbor =
        !!state.selected &&
        Math.abs(state.selected.r - cell.r) + Math.abs(state.selected.c - cell.c) === 1;

      // 目标位（clearing 的块原地爆裂不下坠）
      const targetY = selected ? CELL_Y + 0.42 : CELL_Y;
      if (cell.clearing) {
        this.burst(mesh, cell);
      } else if (mesh.userData.bursting !== true) {
        mesh.position.x += (pos.x - mesh.position.x) * Math.min(1, dt * 14);
        mesh.position.z += (pos.z - mesh.position.z) * Math.min(1, dt * 14);
        const dropIn = mesh.position.y > CELL_Y + 0.05 && !selected;
        mesh.position.y += (targetY - mesh.position.y) * Math.min(1, dt * (dropIn ? 9 : 14));
      }

      // 选中高亮（emissive 提亮），邻块轻微提亮
      const mat = mesh.material as import('three').MeshStandardMaterial;
      const targetEmissive = selected ? 0.45 : neighbor ? 0.16 : 0;
      mat.emissiveIntensity += (targetEmissive - mat.emissiveIntensity) * Math.min(1, dt * 12);
    }

    // 清掉已从棋盘消失的块
    for (const [id, mesh] of this.cellMeshes) {
      if (!alive.has(id)) {
        this.cellGroup.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as import('three').Material).dispose();
        this.cellMeshes.delete(id);
      }
    }

    this.updateDebris(dt);
  }

  private rekindMesh(mesh: import('three').Mesh, kind: number): void {
    const THREE = this.THREE;
    mesh.userData.kind = kind;
    const color = KIND_COLORS[kind % KIND_COLORS.length];
    const mat = mesh.material as import('three').MeshStandardMaterial;
    mat.color.setHex(color);
    mat.emissive.setHex(color);

    // 换形：形状轴变了才重建几何
    const want = kind % 3;
    if (mesh.userData.shape !== want) {
      mesh.geometry.dispose();
      mesh.geometry = buildGeometry(THREE, want);
      mesh.userData.shape = want;
    }
    this.attachSticker(mesh, kind);
  }

  // 消除爆裂：块体回缩 + 撒 6 粒碎片
  private burst(mesh: import('three').Mesh, cell: Match3dCellSnapshot): void {
    if (mesh.userData.bursting) return;
    mesh.userData.bursting = true;

    const color = KIND_COLORS[cell.kind % KIND_COLORS.length];
    const pos = this.gridPos(cell.r, cell.c);
    for (let i = 0; i < 6; i += 1) {
      const debris = new this.THREE.Mesh(
        new this.THREE.BoxGeometry(0.16, 0.16, 0.16),
        new this.THREE.MeshStandardMaterial({ color, roughness: 0.6 })
      );
      debris.position.set(pos.x, CELL_Y, pos.z);
      this.cellGroup.add(debris);
      const angle = (i / 6) * Math.PI * 2;
      this.debris.push({
        mesh: debris,
        vx: Math.cos(angle) * (1.6 + Math.random()),
        vy: 2.6 + Math.random() * 1.4,
        vz: Math.sin(angle) * (1.6 + Math.random()),
        life: 0.55,
      });
    }

    // 块体快速缩没
    const shrink = () => {
      mesh.scale.multiplyScalar(0.78);
      if (mesh.scale.x > 0.06) {
        requestAnimationFrame(shrink);
      } else {
        this.cellGroup.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as import('three').Material).dispose();
        this.cellMeshes.delete(cell.id);
      }
    };
    requestAnimationFrame(shrink);
  }

  private updateDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i -= 1) {
      const d = this.debris[i];
      d.life -= dt;
      d.vy -= 9.5 * dt; // 重力
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += dt * 9;
      d.mesh.rotation.z += dt * 7;
      if (d.life <= 0 || d.mesh.position.y < -1.2) {
        this.cellGroup.remove(d.mesh);
        d.mesh.geometry.dispose();
        (d.mesh.material as import('three').Material).dispose();
        this.debris.splice(i, 1);
      }
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new this.THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.cellGroup.children, false);
    const hit = hits.find((h) => {
      const rc = h.object.userData.rc as { r: number; c: number } | undefined;
      return !!rc;
    });
    if (hit) {
      const rc = hit.object.userData.rc as { r: number; c: number };
      this.onTapCell(rc.r, rc.c);
    }
  }

  startRenderLoop(): void {
    let lastTs = 0;
    const animate = (ts: number): void => {
      this.animationFrameId = requestAnimationFrame(animate);
      const dt = lastTs === 0 ? 0.016 : Math.min((ts - lastTs) / 1000, 0.05);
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
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.boundHandleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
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
    // 图案的几何与材质是各方块共用的，统一释放（贴图按 emoji 缓存，留给下一次进页复用）
    this.stickerGeos.forEach((geo) => geo.dispose());
    this.stickerMats.forEach((mat) => mat?.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export async function createMatch3Board3D(options: Match3dOptions): Promise<Match3Board3D> {
  const THREE = threeRuntime;
  return new Match3Board3D(options, THREE);
}
