// Core
import type { BMVert } from './bm-vert';
import type { BMEdge } from './bm-edge';
import type { BMFace } from './bm-face';
// Types
import type { BMUV } from '@/types/bmesh';

/**
 * Угол полигональной грани. Хранит вершину, исходящее ребро и UV в этой вершине грани.
 *
 * @remarks
 * В собранном контуре {@link BMLoop.edge|edge} соединяет
 * {@link BMLoop.vert|vert} и {@link BMloop.next.vert|next.vert}.
 * Например, для грани `ABCD` угол в `B` хранит вершину `B` и ребро `BC`.
 * Его следующий угол находится в `C`, а предыдущий — в `A`.
 *
 * Каждый подключённый угол входит в два кольца:
 *
 * - По {@link BMLoop.next|next} и {@link BMLoop.prev|prev} обходится контур одной грани.
 *   У всех углов этого кольца одна и та же грань — {@link BMLoop.face|face}.
 * - По {@link BMLoop.radialNext|radialNext} и {@link BMLoop.radialPrev|radialPrev} обходятся
 *   использования одного ребра. У всех углов этого кольца одно и то же ребро — {@link BMLoop.edge|edge}.
 *
 * Если соседняя грань проходит по ребру `BC` от `C` к `B`, её угол
 * для этого ребра хранит вершину `C`. Поэтому переход по {@link BMLoop.radialNext|radialNext}
 * сохраняет ребро, но может привести к другому его концу.
 *
 * @see {@link BMFace.loops} — все углы в порядке обхода грани.
 * @see {@link BMEdge.loops} — все углы, использующие одно ребро.
 *
 * @public
 */
export class BMLoop {
  /** Идентификатор угла, назначенный при создании. */
  public readonly id: number;

  /**
   * Вершина, из которой контур грани выходит по {@link BMLoop.edge|edge}.
   * Углы нескольких граней могут ссылаться на один экземпляр {@link BMVert}.
   */
  public vert: BMVert;

  /**
   * Ребро от вершины этого угла до вершины следующего угла контура.
   *
   * @remarks
   * Началом перехода может быть как вершина {@link BMEdge.a|a}, так и вершина {@link BMEdge.b|b}.
   * Направление обхода задаёт пара вершин {@link BMLoop.vert|vert} и {@link BMLoop.next.vert|next.vert}.
   */
  public edge: BMEdge;

  /** Грань, которой принадлежит угол. */
  public face: BMFace;

  /**
   * Текстурные координаты вершины в этом углу грани.
   *
   * @remarks
   * На UV-шве углы соседних граней могут ссылаться на одну вершину {@link BMVert}
   * и хранить разные UV. Так каждой грани можно назначить свой участок
   * текстуры, сохранив общую геометрическую вершину.
   */
  public uv: BMUV;

  /**
   * Следующий угол в направлении обхода грани.
   * В связанном контуре выполняется `loop.next.prev === loop`.
   */
  public next: BMLoop = this;

  /**
   * Предыдущий угол в направлении обхода грани.
   * Его ребро {@link BMLoop.edge|edge} ведёт к вершине текущего угла.
   */
  public prev: BMLoop = this;

  /**
   * Следующее использование этого же ребра в `radial cycle`.
   * Если у подключённого ребра ровно одно использование, ссылка ведёт
   * на текущий угол.
   */
  public radialNext: BMLoop = this;

  /**
   * Предыдущее использование этого же ребра в `radial cycle`.
   * В связанном кольце выполняется `loop.radialPrev.radialNext === loop`.
   */
  public radialPrev: BMLoop = this;

  /**
   * Создаёт угол с указанными вершиной, ребром, гранью и UV.
   *
   * @remarks
   * Сразу после создания все четыре ссылки обхода указывают на сам угол.
   * При построении грани {@link BMesh} связывает углы в контур и подключает
   * каждый из них к radial cycle соответствующего ребра.
   *
   * Для контура грани кольцо из одного угла — промежуточное состояние:
   * собранная грань содержит хотя бы три угла. Для radial cycle кольцо
   * из одного угла корректно, если ребро используется один раз.
   *
   * @param id - Идентификатор угла.
   * @param vert - Вершина угла.
   * @param edge - Ребро, по которому контур выходит из {@link BMLoop.vert|vert}.
   * @param face - Грань, для которой создаётся угол.
   * @param uv - Текстурные координаты угла. По умолчанию `[0, 0]`.
   * Конструктор копирует пару значений в отдельный массив.
   */
  public constructor(id: number, vert: BMVert, edge: BMEdge, face: BMFace, uv: BMUV = [0, 0]) {
    this.id = id;
    this.vert = vert;
    this.edge = edge;
    this.face = face;
    this.uv = [...uv];
  }
}
