// Core
import type { BMVert } from '@/geometry/bmesh/bm-vert';
import type { BMEdge } from '@/geometry/bmesh/bm-edge';
import type { BMFace } from '@/geometry/bmesh/bm-face';

/**
 * Геометрический элемент топологии {@link BMesh}.
 *
 * @remarks
 * Объединяет вершины, рёбра и полигональные грани
 * в единый дискриминируемый тип.
 *
 * Конкретный тип определяется через свойство `kind`,
 * принимающее одно из значений {@link BMElementKind}.
 *
 * Углы {@link BMLoop} не входят в это объединение,
 * поскольку представляют использование вершины и ребра
 * в контексте конкретной грани.
 *
 * @example Получение уникальных вершин нескольких элементов
 * ```ts
 * const elements: BMElement[] = [
 *   vertex,
 *   edge,
 *   face,
 * ];
 *
 * const vertices = mesh.collectVertices(elements);
 * ```
 *
 * @see {@link BMElementKind} — виды геометрических элементов.
 * @see {@link BMesh.collectVertices} — получение уникальных вершин.
 *
 * @public
 */
export type BMElement = BMVert | BMEdge | BMFace;
