// Core
import type { BMVert } from './bm-vert';
import type { BMFace } from './bm-face';
import type { BMLoop } from './bm-loop';
// Helpers
import { collectCycle } from './collect-cycle';
// Types
import { BMElementKind, type BMDiskLink } from '@/types/bmesh';

/**
 * Ребро между двумя геометрическими вершинами {@link BMVert}.
 *
 * @remarks
 * В структуре {@link BMesh} ребро является связующим элементом между вершинами и гранями
 * и одновременно участвует в нескольких топологических циклах:
 *
 * 1. **Концы ребра:** соединяет вершины {@link BMEdge.a|a} и {@link BMEdge.b|b}
 *    (порядок концов не фиксирует направление обхода в гранях).
 * 2. **Disk cycle вершины `a`:** связано с остальными рёбрами, инцидентными вершине
 *    {@link BMEdge.a|a} (доступ через {@link BMEdge.disk|disk(a)}).
 * 3. **Disk cycle вершины `b`:** связано с остальными рёбрами, инцидентными вершине
 *    {@link BMEdge.b|b} (доступ через {@link BMEdge.disk|disk(b)}).
 * 4. **Radial cycle граней:** через точку входа {@link BMEdge.loop|loop} связывает все
 *    использования этого ребра в смежных гранях ({@link BMEdge.loops|loops}, {@link BMEdge.faces|faces}).
 *
 * @example Обход смежных граней и соседних рёбер вокруг вершины
 * ```ts
 * // Получаем все грани, делящие это ребро
 * for (const face of edge.faces) {
 *   console.log('Смежная грань:', face.id);
 * }
 *
 * // Получаем следующее ребро вокруг вершины edge.a (по disk cycle)
 * const nextEdgeAroundA = edge.disk(edge.a).next;
 * ```
 *
 * @see {@link BMVert} — вершина меша
 * @see {@link BMLoop} — угол грани (узел radial cycle)
 * @see {@link BMFace} — полигональная грань
 * @see {@link BMesh.addEdge} — создание ребра в составе меша.
 *
 * @public
 */
export class BMEdge {
  /**
   * Признак ребра при различении элементов {@link BMElement} по полю {@link BMEdge.kind|kind}.
   *
   * @readonly
   */
  public readonly kind: BMElementKind.Edge = BMElementKind.Edge;

  /**
   * Идентификатор, назначенный ребру вызывающим кодом.
   *
   * @readonly
   */
  public readonly id: number;

  /**
   * Первый конец ребра.
   *
   * @remarks
   * Названия {@link BMEdge.a|a} и {@link BMEdge.b|b} не задают направление обхода,
   * поэтому разные грани могут проходить по этому ребру в противоположных направлениях.
   */
  public a: BMVert;

  /**
   * Второй конец ребра.
   *
   * @remarks
   * Названия {@link BMEdge.a|a} и {@link BMEdge.b|b} не задают направление обхода,
   * поэтому разные грани могут проходить по этому ребру в противоположных направлениях.
   */
  public b: BMVert;

  /**
   * Одно из использований ребра в контуре грани.
   *
   * @remarks
   * Это точка входа в radial cycle, через {@link BMLoop.radialNext|radialNext} можно получить остальные использования.
   *
   * `null` означает, что ребро не принадлежит ни одной грани.
   *
   * @defaultValue null
   */
  public loop: BMLoop | null = null;

  /**
   * Соседние рёбра вокруг вершины {@link BMEdge.a|a}.
   *
   * @remarks
   * Начальные ссылки на `this` образуют кольцо из одного ребра.
   * При подключении к вершине {@link BMesh} вставит ребро
   * в существующий disk cycle, если он уже есть.
   *
   * @readonly
   */
  private readonly _diskA: BMDiskLink = { next: this, prev: this };

  /**
   * Соседние рёбра вокруг вершины {@link BMEdge.b|b}.
   *
   * @remarks
   * Начальные ссылки на `this` образуют кольцо из одного ребра.
   * При подключении к вершине {@link BMesh} вставит ребро
   * в существующий disk cycle, если он уже есть.
   *
   * @readonly
   */
  private readonly _diskB: BMDiskLink = { next: this, prev: this };

  /**
   * Создаёт новый экземпляр ребра между двумя разными вершинами.
   *
   * @remarks
   * Конструктор проверяет только **топологическую идентичность** вершин (`a === b`),
   * запрещая создание ребра-петли (соединяющего вершину саму с собой).
   *
   * Две разные вершины {@link BMVert} могут иметь одинаковые пространственные координаты —
   * такое ребро будет геометрически вырожденным (нулевой длины), но топологически корректным
   * и не вызовет ошибку при создании.
   *
   * **Примечание:** вызов конструктора напрямую лишь создаёт объект ребра, но не регистрирует
   * его в структурах {@link BMesh} и не встраивает в disk cycles вершин. Для полноценного
   * добавления ребра в меш используйте {@link BMesh.addEdge|addEdge()}.
   *
   * @param id - Уникальный числовой идентификатор ребра внутри {@link BMesh}.
   * @param a - Первая концевая вершина.
   * @param b - Вторая концевая вершина (не должна совпадать с `a`).
   *
   * @throws {@link Error}, если `a === b` (попытка соединить вершину саму с собой).
   */
  public constructor(id: number, a: BMVert, b: BMVert) {
    if (a === b) throw new Error('An edge must connect two different vertices.');

    this.id = id;
    this.a = a;
    this.b = b;
  }

  /**
   * Возвращает disk-связи для указанного конца ребра.
   *
   * @remarks
   * Одно ребро одновременно принадлежит двум disk cycles — вокруг вершины
   * {@link BMEdge.a|a} и вокруг {@link BMEdge.b|b}. Параметр `vertex`
   * определяет, для какого из двух циклов нужно получить узел связей.
   *
   * Метод возвращает **исходную** структуру {@link BMDiskLink},
   * а не её копию — внутренние операции {@link BMesh} могут изменять её поля
   * `next` и `prev` при перестройке топологии.
   *
   * @param vertex - Одна из концевых вершин этого ребра ({@link BMEdge.a|a} или {@link BMEdge.b|b}).
   * @returns Узел связей {@link BMDiskLink} в disk cycle вокруг переданной вершины.
   * @throws {@link Error}, если переданная вершина не является концом этого ребра.
   *
   * @example Получение следующего ребра вокруг каждой из вершин
   * ```ts
   * // Следующее ребро вокруг вершины A
   * const nextAroundA = edgeAB.disk(vertexA).next;
   *
   * // Следующее ребро вокруг вершины B
   * const nextAroundB = edgeAB.disk(vertexB).next;
   * ```
   *
   * @see {@link BMVert.edges} — все рёбра вокруг вершины в порядке обхода disk cycle.
   */
  public disk(vertex: BMVert): BMDiskLink {
    if (vertex === this.a) return this._diskA;
    if (vertex === this.b) return this._diskB;

    // Использовать disk cycle этого ребра вокруг посторонней
    // вершины невозможно: ребро с ней не соединено
    throw new Error('The vertex does not belong to this edge.');
  }

  /**
   * Углы граней, использующие это ребро, в порядке обхода radial cycle.
   *
   * @remarks
   * Обход начинается с {@link BMEdge.loop} и продолжается по
   * {@link BMLoop.radialNext}. Если у ребра нет граней, результат пуст.
   *
   * Каждое чтение создаёт новый массив ссылок на существующие углы.
   * Для кольца из `k` углов обход занимает `O(k)` времени
   * и требует `O(k)` дополнительной памяти.
   *
   * @throws {@link Error}, если обход повторно встретил угол до возврата
   * в начальный угол кольца.
   *
   * @see {@link BMEdge.faces} — грани, которым принадлежат эти углы.
   */
  public get loops(): readonly BMLoop[] {
    return collectCycle(this.loop, (loop) => loop.radialNext);
  }

  /**
   * Грани, использующие это ребро, в порядке обхода radial cycle.
   *
   * @remarks
   * Для каждого угла из {@link BMEdge.loops} геттер берёт {@link BMLoop.face}.
   * Угловая сортировка вокруг ребра не гарантируется.
   * После перестройки топологии прочитай свойство повторно, чтобы получить
   * актуальный состав граней.
   *
   * @throws {@link Error}, если при обходе radial cycle угол повторился до возврата
   * в начальный угол кольца.
   */
  public get faces(): readonly BMFace[] {
    return this.loops.map((loop) => loop.face);
  }
}
