import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { fitCameraDistance } from '@/utils/fitCamera';

/**
 * 3D 场景的取景：相机距离必须随容器宽高比变化。
 * 回归背景——消消乐 3D 写死相机距离，竖屏容器窄，左右两列被裁掉。
 */
const BOX = { x: 5, yMin: -0.9, yMax: 1.2, z: 5 };
// 五子棋 3D 棋盘的底座（gomoku3d 的 FIT_BOX）
const BOARD_BOX = { x: 8.9, yMin: -1.3, yMax: 1.25, z: 8.9 };
const rad = (deg: number): number => (deg * Math.PI) / 180;

// 从注视点指向相机的方向：phi 是与水平面的夹角，theta 是绕竖直轴的转角（拖拽旋转改的就是它）
const backDir = (thetaDeg: number, phiDeg: number): THREE.Vector3 => {
  const theta = rad(thetaDeg);
  const phi = rad(phiDeg);
  return new THREE.Vector3(
    Math.cos(phi) * Math.sin(theta),
    Math.sin(phi),
    Math.cos(phi) * Math.cos(theta)
  );
};

const projectBox = (camera: THREE.PerspectiveCamera, box = BOX): THREE.Vector3[] => {
  const points: THREE.Vector3[] = [];
  for (const x of [-box.x, box.x]) {
    for (const y of [box.yMin, box.yMax]) {
      for (const z of [-box.z, box.z]) points.push(new THREE.Vector3(x, y, z).project(camera));
    }
  }
  return points;
};

const project = (camera: THREE.PerspectiveCamera, dist: number): THREE.Vector3[] => {
  const target = new THREE.Vector3(0, 0, 0.2);
  const back = backDir(0, 42);
  camera.position.copy(target).addScaledVector(back, dist);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  // project() 用的是 matrixWorldInverse，它只在 updateMatrixWorld 时刷新（渲染循环里每帧都会调）
  camera.updateMatrixWorld(true);
  return projectBox(camera, BOX);
};

const outside = (points: THREE.Vector3[]): boolean =>
  points.some((p) => Math.abs(p.x) > 1 || Math.abs(p.y) > 1);

describe('fitCameraDistance', () => {
  it.each([0.45, 0.6, 1, 1.7])('宽高比 %s：包围盒整体在画面内', (aspect) => {
    const camera = new THREE.PerspectiveCamera(46, aspect, 0.1, 400);
    const dist = fitCameraDistance(
      THREE,
      camera,
      new THREE.Vector3(0, 0, 0.2),
      new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42))),
      BOX
    );
    expect(dist).toBeGreaterThan(0);
    expect(outside(project(camera, dist))).toBe(false);
  });

  it('窄容器比宽容器退得更远', () => {
    const back = new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42)));
    const target = new THREE.Vector3(0, 0, 0.2);
    const narrow = fitCameraDistance(
      THREE,
      new THREE.PerspectiveCamera(46, 0.6, 0.1, 400),
      target,
      back,
      BOX
    );
    const wide = fitCameraDistance(
      THREE,
      new THREE.PerspectiveCamera(46, 1.7, 0.1, 400),
      target,
      back,
      BOX
    );
    expect(narrow).toBeGreaterThan(wide);
  });

  it('求得的距离确实是最小的：再靠近一成就有角点出画', () => {
    const camera = new THREE.PerspectiveCamera(46, 0.6, 0.1, 400);
    const dist = fitCameraDistance(
      THREE,
      camera,
      new THREE.Vector3(0, 0, 0.2),
      new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42))),
      BOX
    );
    expect(outside(project(camera, dist * 0.9))).toBe(true);
  });

  it('不改动传入的相机与向量', () => {
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
    const target = new THREE.Vector3(1, 2, 3);
    const back = new THREE.Vector3(0, 0.5, 0.866);
    fitCameraDistance(THREE, camera, target, back, BOX);
    expect(camera.position.toArray()).toEqual([0, 0, 0]);
    expect(target.toArray()).toEqual([1, 2, 3]);
    expect(back.toArray()).toEqual([0, 0.5, 0.866]);
  });

  // 回归背景——五子棋 3D 写死相机距离 15.5：默认视角底座顶满画框，拖拽旋转后近端两角直接出画。
  // 注视点和棋盘 3D 实际用的一样：从中心往近端偏 1.3（不然透视会把棋盘挤向画面下方）
  it.each([
    [0, 56],
    [30, 56],
    [45, 56],
    [45, 30],
    [90, 56],
    [180, 12.6],
  ])('任意拖拽视角（θ=%s° φ=%s°）：棋盘底座整体在画面内', (thetaDeg, phiDeg) => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    const back = backDir(thetaDeg, phiDeg);
    const target = backDir(thetaDeg, 0).multiplyScalar(1.3);
    const dist = fitCameraDistance(THREE, camera, target, back, BOARD_BOX);
    camera.position.copy(target).addScaledVector(back, dist);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const points = projectBox(camera, BOARD_BOX);
    expect(outside(points)).toBe(false);
    // 留了边：最靠边的角点离画框至少还有 2% 画面
    const edge = Math.max(...points.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
    expect(edge).toBeLessThan(0.98);
  });

  it('写死的 15.5 在正方形画框里确实装不下底座（回归用例的前提）', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    const back = backDir(0, 56);
    camera.position.copy(back).multiplyScalar(15.5);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    expect(outside(projectBox(camera, BOARD_BOX))).toBe(true);
  });

  it('正对（θ=0）时相机保持水平：包围盒在画面里左右对称', () => {
    const camera = new THREE.PerspectiveCamera(45, 0.8, 0.1, 400);
    const back = backDir(0, 56);
    const dist = fitCameraDistance(THREE, camera, new THREE.Vector3(0, 0, 0), back, BOARD_BOX);
    camera.position.copy(back).multiplyScalar(dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const xs = projectBox(camera, BOARD_BOX).map((p) => p.x);
    expect(Math.max(...xs)).toBeCloseTo(-Math.min(...xs), 5);
  });
});
