// Core
import type { BMVert } from './bm-vert';
import type { BMEdge } from './bm-edge';
import type { BMFace } from './bm-face';

// Helpers
import { bindLinks } from './links';

// Types
import type { BMUV } from '@/types/bmesh';

/**
 * Угол полигональной грани.
 *
 * @remarks
 * Каждый экземпляр BMLoop связывает три элемента топологии.
 *
 * - {@link BMLoop.vert|vert} — вершина текущего угла.
 * - {@link BMLoop.edge|edge} — исходящее ребро контура.
 * - {@link BMLoop.face|face} — грань, которой принадлежит угол.
 *
 * Основной инвариант корректно подключённого угла заключается
 * в том, что `edge` соединяет `vert` и `next.vert`.
 *
 * Например, для грани `ABCD` угол в вершине B содержит:
 *
 * - `vert = B`
 * - `edge = BC`
 * - `face = ABCD`
 *
 * Каждый BMLoop одновременно участвует в двух независимых
 * двусвязных кольцах.
 *
 * 1. **Loop cycle** через {@link BMLoop.next|next}
 *    и {@link BMLoop.prev|prev}.
 *    Определяет последовательность углов одной грани.
 *
 * 2. **Radial cycle** через {@link BMLoop.radialNext|radialNext}
 *    и {@link BMLoop.radialPrev|radialPrev}.
 *    Связывает использования одного ребра в разных гранях.
 *
 * Если соседняя грань проходит по ребру BC от C к B,
 * соответствующий угол этой грани будет хранить вершину C.
 *
 * Поэтому переход по radial cycle сохраняет ребро,
 * при этом вершина и грань могут изменяться.
 *
 * @example Получение соседних углов
 * ```ts
 * const nextCorner = loop.next;
 * const previousCorner = loop.prev;
 *
 * const nextUseOfEdge = loop.radialNext;
 * ```
 *
 * @see {@link BMFace.loops} — контур грани.
 * @see {@link BMEdge.loops} — использования ребра.
 * @see {@link BMesh.addFace} — построение связей углов.
 *
 * @public
 */
export class BMLoop {
  /**
   * Устойчивый идентификатор угла внутри {@link BMesh}.
   *
   * Используется для различения отдельных углов,
   * включая углы с общей вершиной или общим ребром.
   */
  public readonly id: number;

  /**
   * Геометрическая вершина текущего угла.
   *
   * @remarks
   * Несколько углов разных граней могут ссылаться
   * на один экземпляр {@link BMVert}.
   *
   * Координаты геометрической вершины внутри угла
   * дополнительно не копируются.
   *
   * @see {@link BMVert.position}
   */
  public readonly vert: BMVert;

  /**
   * Ребро, по которому контур выходит из текущей вершины.
   *
   * @remarks
   * В корректном контуре соединяет вершины
   * `vert` и `next.vert`.
   *
   * Направление использования ребра определяется
   * последовательностью углов текущей грани.
   *
   * Порядок концов {@link BMEdge.a|a}
   * и {@link BMEdge.b|b} может быть противоположным.
   *
   * @see {@link BMEdge.loops}
   * @see {@link BMLoop.next}
   */
  public readonly edge: BMEdge;

  /**
   * Полигональная грань, которой принадлежит угол.
   *
   * @remarks
   * Все углы одного loop cycle должны ссылаться
   * на один экземпляр {@link BMFace}.
   *
   * @see {@link BMFace.loop}
   * @see {@link BMFace.loops}
   */
  public readonly face: BMFace;

  /**
   * Внутреннее хранилище текстурных координат.
   */
  #uv!: Readonly<BMUV>;

  /**
   * Текстурные координаты текущего угла.
   *
   * @remarks
   * Значение относится к конкретному использованию
   * вершины в контуре полигональной грани.
   *
   * Углы соседних граней могут иметь разные UV,
   * даже если их свойства {@link BMLoop.vert|vert}
   * ссылаются на одну геометрическую вершину.
   *
   * При присваивании входной кортеж копируется.
   * Полученный кортеж защищён от изменения по индексу.
   *
   * @defaultValue `[0, 0]`
   *
   * @throws {@link Error} при некорректном количестве компонентов
   * или передаче не конечных чисел.
   *
   * @example
   * ```ts
   * loop.uv = [0.25, 0.75];
   * ```
   *
   * @see {@link BMUV}
   */
  public get uv(): Readonly<BMUV> {
    return this.#uv;
  }

  public set uv(value: Readonly<BMUV>) {
    // Отделяем сохранённые координаты от входного массива.
    const snapshot = Array.from(value);

    if (snapshot.length !== 2 || !snapshot.every(Number.isFinite)) throw new Error('Invalid uv.');

    this.#uv = Object.freeze(snapshot as BMUV);
  }

  /**
   * Следующий угол контура той же грани.
   *
   * @remarks
   * Последовательность переходов через `next`
   * определяет направление обхода грани.
   *
   * В корректном кольце выполняется условие
   * `next.prev === this`.
   *
   * Первоначальная ссылка на текущий экземпляр
   * образует временное одноэлементное кольцо.
   *
   * Полноценный контур грани должен содержать
   * как минимум три угла.
   *
   * @defaultValue `this`
   *
   * @see {@link BMLoop.prev}
   */
  declare readonly next: BMLoop;

  /**
   * Предыдущий угол контура той же грани.
   *
   * @remarks
   * Позволяет выполнять обход грани
   * в обратном направлении.
   *
   * В корректном кольце выполняется условие
   * `prev.next === this`.
   *
   * @defaultValue `this`
   *
   * @see {@link BMLoop.next}
   */
  declare readonly prev: BMLoop;

  /**
   * Следующее использование того же ребра.
   *
   * @remarks
   * Все углы одного radial cycle должны ссылаться
   * на один экземпляр {@link BMEdge}.
   *
   * Если ребро используется только одной гранью,
   * ссылка указывает на текущий угол.
   *
   * При наличии нескольких граней переход позволяет
   * получить другое использование этого ребра.
   *
   * В корректном кольце выполняется условие
   * `radialNext.radialPrev === this`.
   *
   * @defaultValue `this`
   *
   * @see {@link BMLoop.radialPrev}
   * @see {@link BMEdge.loop}
   */
  declare readonly radialNext: BMLoop;

  /**
   * Предыдущее использование того же ребра.
   *
   * @remarks
   * Позволяет выполнять обратный обход radial cycle.
   *
   * В корректном кольце выполняется условие
   * `radialPrev.radialNext === this`.
   *
   * @defaultValue `this`
   *
   * @see {@link BMLoop.radialNext}
   */
  declare readonly radialPrev: BMLoop;

  /**
   * Создаёт экземпляр угла полигональной грани.
   *
   * @remarks
   * Первоначально оба кольца содержат только создаваемый угол.
   *
   * Соединение с остальными углами контура и подключение
   * к radial cycle ребра выполняются при создании грани
   * через {@link BMesh.addFace}.
   *
   * Переданные вершина, ребро и грань сохраняются по ссылке.
   * Текстурные координаты копируются.
   *
   * @param id - Идентификатор угла.
   * @param vert - Геометрическая вершина угла.
   * @param edge - Исходящее ребро контура.
   * @param face - Грань, которой принадлежит угол.
   * @param uv - Начальные текстурные координаты.
   *
   * @throws {@link Error} при некорректных текстурных координатах.
   */
  public constructor(
    id: number,
    vert: BMVert,
    edge: BMEdge,
    face: BMFace,
    uv: Readonly<BMUV> = [0, 0],
  ) {
    this.id = id;
    this.vert = vert;
    this.edge = edge;
    this.face = face;

    // Сеттер проверяет координаты и сохраняет их копию.
    this.uv = uv;

    // Инициализируем два независимых одиночных кольца.
    //
    // Первое будет использоваться для обхода грани.
    // Второе — для обхода использований ребра.
    bindLinks<BMLoop>(this, { next: this, prev: this, radialNext: this, radialPrev: this });
  }
}
