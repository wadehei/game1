import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

/**
 * Three.js 按需运行时
 *
 * 背景：3D 模块原先用 `await import('three')` 把整个命名空间当值注入，
 * Rollup 无法证明只访问了静态属性，只能把 three 的全部导出都打进 chunk
 * （实测 735KB，里面还躺着 AnimationMixer / Skeleton / AudioListener 等从未使用的模块）。
 *
 * 这里改成具名导入 + 组装对象：只保留项目实际用到的构造器与常量，
 * 其余交给 tree-shaking。新增 3D 用法时在这里补一行即可——
 * 漏补会在运行时表现为 `undefined is not a constructor`，本地开一次 3D 页即可发现。
 */
export const threeRuntime = {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
};

/** 3D 模块里 `THREE` 参数/字段的类型（只包含运行时实际提供的成员） */
export type ThreeRuntime = typeof threeRuntime;
