// Core
import type { BMVert } from './bm-vert';
import type { BMLoop } from './bm-loop';
// Helpers
import { collectCycle } from './collect-cycle';
// Types
import { BMElementKind } from '@/types/bmesh';

/**
 * Полигональная грань с одним замкнутым контуром.
 *
 * @remarks
 * Контур состоит из углов {@link BMLoop}.
 *
 * Каждый угол хранит ссылку на свою вершину
 * в {@link BMLoop.vert|vert} и на ребро в {@link BMLoop.edge|edge}.
 *
 * Это ребро соединяет вершину угла с вершиной следующего угла.
 *
 * Например, у четырёхугольника `ABCD` угол в `A` использует ребро `AB`,
 * угол в `B` — ребро `BC`, угол в `C` — ребро `CD`, а угол в `D` —
 * замыкающее ребро `DA`.
 *
 * Из последнего угла {@link BMLoop.next|next} ведёт обратно в угол при `A`.
 *
 * Координаты хранятся в общих вершинах {@link BMVert}. При перемещении
 * такой вершины меняется геометрия всех граней, которые её используют.
 *
 * @example
 * Получить концы каждого ребра в направлении обхода грани.
 *
 * ```ts
 * for (const corner of face.loops) {
 *   const start = corner.vert;
 *   const end = corner.next.vert;
 *   console.log(corner.edge.id, start.id, end.id);
 * }
 * ```
 *
 * @public
 */
export class BMFace {
  /**
   * Признак грани при различении элементов {@link BMElement} по полю {@link BMEdge.kind|kind}.
   *
   * @readonly
   */
  public readonly kind: BMElementKind.Face = BMElementKind.Face;

  /**
   * Идентификатор грани, переданный при создании.
   *
   * @readonly
   */
  public readonly id: number;

  /**
   * Индекс слота материала, назначенного грани.
   *
   * @remarks
   * При построении геометрии для `Three.js` этот индекс связывает грань
   * с материалом меша.
   *
   * Сам объект материала хранится в слое отображения.
   */
  public materialIndex: number;

  /**
   * Угол, с которого начинается обход контура.
   *
   * @remarks
   * Начальным может быть любой угол этой грани. Переход по
   * {@link BMLoop.next|next} ведёт вперёд по контуру, а по
   * {@link BMLoop.prev|prev} — назад. Выбор другого начального угла
   * сохраняет ориентацию грани.
   *
   * Операции {@link BMesh} устанавливают эту ссылку при построении контура
   * и сбрасывают её при удалении грани.
   *
   * @defaultValue `null`
   */
  public loop: BMLoop | null = null;

  /**
   * Создаёт грань с заданным идентификатором и слотом материала.
   *
   * @remarks
   * Сразу после создания {@link BMFace.loop|loop} равен `null`.
   * Операция добавления грани в {@link BMesh} связывает углы в кольцо
   * и назначает один из них точкой входа.
   *
   * @param id - Идентификатор, назначенный вызывающим кодом.
   * @param materialIndex - Индекс слота материала. По умолчанию `0`.
   */
  public constructor(id: number, materialIndex = 0) {
    this.id = id;
    this.materialIndex = materialIndex;
  }

  /**
   * Углы грани в порядке обхода от {@link BMFace.loop|loop} по {@link BMLoop.next|next}.
   *
   * @remarks
   * Начальный угол попадает в результат один раз. Порядок углов задаёт
   * последовательность рёбер по границе полигона и ориентацию грани.
   *
   * @returns Новый массив ссылок на углы. Если точка входа равна `null`,
   * возвращается пустой массив.
   *
   * @throws {@link Error}, если обход повторно встретил угол до возврата
   * к начальному углу.
   */
  public get loops(): readonly BMLoop[] {
    return collectCycle(this.loop, (loop) => loop.next);
  }

  /**
   * Вершины грани в порядке обхода её контура.
   *
   * @remarks
   * Для каждого угла из {@link BMFace.loops|loops} берётся его {@link BMLoop.vert|vert}.
   * Замыкающее ребро соединяет последнюю вершину массива с первой.
   *
   * @returns Новый массив ссылок на существующие вершины.
   * При пустом контуре массив пуст.
   * Если состав контура изменился, повторное чтение
   * свойства вернёт актуальную последовательность.
   *
   * @throws {@link Error}, если при обходе контура угол повторился до возврата к начальному углу.
   */
  public get vertices(): readonly BMVert[] {
    return this.loops.map((loop) => loop.vert);
  }
}
