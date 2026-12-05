// Core
import type { BMVert } from '../../geometry/bmesh/bm-vert';
import type { BMEdge } from '../../geometry/bmesh/bm-edge';
import type { BMFace } from '../../geometry/bmesh/bm-face';

/**
 * Геометрический элемент, который может участвовать в выделении
 *
 * Поле `kind` у каждого класса позволяет определить его тип через {@link BMElementKind}
 *
 * @public
 * @type
 */
export type BMElement = BMVert | BMEdge | BMFace;
