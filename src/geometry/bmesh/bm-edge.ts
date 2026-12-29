// Core
import type { BMVert } from './bm-vert';
import type { BMFace } from './bm-face';
import type { BMLoop } from './bm-loop';

// Helpers
import { collectCycle } from './collect-cycle';
import { bindLinks, diskLink } from './links';

// Types
import { BMElementKind, type BMDiskLink } from '@/types/bmesh';

/**
 * Ребро между двумя геометрическими вершинами {@link BMVert}.
 *
 * @remarks
 * В структуре {@link BMesh} ребро связывает вершины
 * с использующими его полигональными гранями.
 *
 * Одно ребро одновременно участвует в нескольких
 * топологических циклах.
 *
 * 1. **Disk cycle вершины `a`** — связывает ребро
 *    с остальными рёбрами, инцидентными первому концу.
 *
 * 2. **Disk cycle вершины `b`** — связывает ребро
 *    с остальными рёбрами, инцидентными второму концу.
 *
 * 3. **Radial cycle** — связывает все использования
 *    этого ребра в контурах полигональных граней.
 *
 * Концы {@link BMEdge.a|a} и {@link BMEdge.b|b}
 * определяют топологическую связь двух вершин.
 *
 * Направление использования ребра внутри конкретной грани
 * определяется последовательностью углов {@link BMLoop}.
 *
 * Ребро может существовать без связанных граней
 * или использоваться произвольным количеством граней.
 *
 * @example Обход смежных граней
 * ```ts
 * for (const face of edge.faces) {
 *   console.log(face.id);
 * }
 * ```
 *
 * @example Получение соседних рёбер
 * ```ts
 * const nextAroundA = edge.disk(edge.a).next;
 * const nextAroundB = edge.disk(edge.b).next;
 * ```
 *
 * @see {@link BMVert} — геометрическая вершина.
 * @see {@link BMLoop} — использование ребра в грани.
 * @see {@link BMFace} — полигональная грань.
 * @see {@link BMesh.addEdge} — создание ребра в топологии.
 *
 * @public
 */
export class BMEdge {
  /**
   * Признак ребра при различении элементов {@link BMElement}.
   *
   * @see {@link BMElementKind.Edge}
   */
  public readonly kind: BMElementKind.Edge = BMElementKind.Edge;

  /**
   * Устойчивый идентификатор ребра внутри {@link BMesh}.
   *
   * @see {@link BMesh.getEdge} — получение ребра по ID.
   */
  public readonly id: number;

  /**
   * Первый конец ребра.
   *
   * @remarks
   * Названия {@link BMEdge.a|a} и {@link BMEdge.b|b}
   * не задают направление обхода ребра в контуре грани.
   *
   * Связи вокруг этой вершины доступны через
   * {@link BMEdge.disk|disk(a)}.
   *
   * @see {@link BMEdge.b}
   */
  public readonly a: BMVert;

  /**
   * Второй конец ребра.
   *
   * @remarks
   * Должен ссылаться на экземпляр вершины,
   * отличный от {@link BMEdge.a|a}.
   *
   * Связи вокруг этой вершины доступны через
   * {@link BMEdge.disk|disk(b)}.
   *
   * @see {@link BMEdge.a}
   */
  public readonly b: BMVert;

  /**
   * Одно из использований ребра в контуре грани.
   *
   * @remarks
   * Используется как точка входа в radial cycle.
   *
   * Через {@link BMLoop.radialNext|radialNext} доступны
   * остальные использования этого же ребра.
   *
   * Значение `null` означает, что ребро не участвует
   * ни в одном контуре полигональной грани.
   *
   * При подключении и удалении граней точка входа
   * может изменяться.
   *
   * @defaultValue `null`
   *
   * @see {@link BMEdge.loops}
   * @see {@link BMEdge.faces}
   */
  declare readonly loop: BMLoop | null;

  /**
   * Связи ребра в disk cycle вокруг вершины `a`.
   *
   * Начальные ссылки на текущее ребро образуют
   * одноэлементное двусвязное кольцо.
   *
   * При регистрации ребра в BMesh оно подключается
   * к существующему кольцу вершины.
   */
  readonly #diskA: BMDiskLink = diskLink(this);

  /**
   * Связи ребра в disk cycle вокруг вершины `b`.
   *
   * Содержит независимую пару ссылок, поскольку
   * оба конца ребра имеют собственные кольца.
   */
  readonly #diskB: BMDiskLink = diskLink(this);

  /**
   * Создаёт ребро между двумя различными вершинами.
   *
   * @remarks
   * Проверяется топологическая идентичность вершин.
   * Соединение вершины с самой собой запрещено.
   *
   * Два разных экземпляра {@link BMVert} могут иметь
   * одинаковые пространственные координаты.
   *
   * Такое ребро будет геометрически вырожденным,
   * но допустимым с точки зрения проверки его концов.
   *
   * Прямой вызов конструктора не регистрирует ребро
   * в хранилище BMesh и не подключает его к вершинам.
   *
   * Для полноценного добавления ребра используйте
   * {@link BMesh.addEdge|addEdge()}.
   *
   * @param id - Идентификатор ребра.
   * @param a - Первая концевая вершина.
   * @param b - Вторая концевая вершина.
   *
   * @throws {@link Error}, если `a === b`.
   */
  public constructor(id: number, a: BMVert, b: BMVert) {
    if (a === b) throw new Error('An edge must connect two different vertices.');

    this.id = id;
    this.a = a;
    this.b = b;

    // Первоначально ребро не используется ни одной гранью.
    bindLinks<BMEdge>(this, { loop: null });
  }

  /**
   * Возвращает disk-связи для указанного конца ребра.
   *
   * @remarks
   * Параметр `vertex` определяет, для какого из двух
   * независимых disk cycles требуется получить связи.
   *
   * Метод возвращает доступное для чтения представление
   * {@link BMDiskLink}.
   *
   * Сохранённая ссылка продолжает отражать изменения
   * `next` и `prev` при перестройке соответствующего кольца.
   *
   * Получение связей выполняется за O(1).
   *
   * @param vertex - Одна из концевых вершин ребра.
   *
   * @returns Связи ребра вокруг указанной вершины.
   *
   * @throws {@link Error}, если вершина не является концом ребра.
   *
   * @example
   * ```ts
   * const disk = edge.disk(vertex);
   *
   * console.log(disk.next.id);
   * console.log(disk.prev.id);
   * ```
   *
   * @see {@link BMVert.edges} — полный обход disk cycle.
   */
  public disk(vertex: BMVert): BMDiskLink {
    if (vertex === this.a) return this.#diskA;

    if (vertex === this.b) return this.#diskB;

    // Ребро не входит в disk cycle посторонней вершины.
    throw new Error('The vertex does not belong to this edge.');
  }

  /**
   * Все использования ребра в контурах полигональных граней.
   *
   * @remarks
   * Выполняет полный обход radial cycle, начиная
   * с {@link BMEdge.loop|loop}.
   *
   * Количество углов позволяет определить количество
   * использований ребра в топологии.
   *
   * - `0` — свободное ребро.
   * - `1` — граничное ребро поверхности.
   * - `2` — ребро, используемое двумя гранями.
   * - `3` и более — ребро с несколькими смежными гранями.
   *
   * Количество использований само по себе не проверяет
   * согласованность ориентации соседних граней.
   *
   * Время обхода составляет O(k), где `k` —
   * количество использований ребра.
   *
   * @returns Массив углов в порядке обхода radial cycle.
   *
   * @throws {@link Error} при некорректном замыкании кольца.
   *
   * @see {@link BMLoop.radialNext}
   * @see {@link BMLoop.radialPrev}
   */
  public get loops(): readonly BMLoop[] {
    return collectCycle(this.loop, (loop) => loop.radialNext);
  }

  /**
   * Все полигональные грани, использующие это ребро.
   *
   * @remarks
   * Извлекает ссылки на {@link BMFace} из каждого угла
   * в {@link BMEdge.loops|loops}.
   *
   * Порядок граней соответствует обходу radial cycle
   * и не гарантирует их геометрическую сортировку
   * вокруг ребра.
   *
   * @returns Новый массив ссылок на смежные грани.
   * Для свободного ребра возвращается пустой массив.
   *
   * @example Получение пары смежных граней
   * ```ts
   * const faces = edge.faces;
   *
   * if (faces.length === 2) {
   *   const [first, second] = faces;
   *
   *   console.log(first, second);
   * }
   * ```
   *
   * @see {@link BMEdge.loops}
   * @see {@link BMLoop.face}
   */
  public get faces(): readonly BMFace[] {
    return this.loops.map((loop) => loop.face);
  }
}
