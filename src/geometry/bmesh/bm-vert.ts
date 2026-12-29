// Core
import type { BMEdge } from '@/geometry/bmesh/bm-edge';

// Helpers
import { collectCycle } from '@/geometry/bmesh/collect-cycle';
import { bindLinks } from '@/geometry/bmesh/links';

// Types
import { BMElementKind, type BMPosition } from '@/types/bmesh';

/**
 * Геометрическая вершина полигональной топологии.
 *
 * @remarks
 * Вершина хранит локальные координаты и точку входа
 * в кольцо инцидентных рёбер — disk cycle.
 *
 * Несколько рёбер и граней могут использовать один экземпляр {@link BMVert}.
 * Изменение {@link BMVert.position|position} влияет на всю связанную с вершиной геометрию.
 *
 * Для хранения инцидентных рёбер используется двусвязное кольцо,
 * сформированное структурами {@link BMDiskLink}.
 *
 * Вершина может существовать независимо от рёбер и граней.
 * В этом случае она считается изолированной.
 *
 * @example Создание вершины и обход инцидентных рёбер
 * ```ts
 * const mesh = new BMesh();
 *
 * const a = mesh.addVertex([0, 0, 0]);
 * const b = mesh.addVertex([1, 0, 0]);
 * const c = mesh.addVertex([0, 1, 0]);
 *
 * mesh.addEdge(a, b);
 * mesh.addEdge(a, c);
 *
 * for (const edge of a.edges) {
 *   console.log(edge.id);
 * }
 * ```
 *
 * @see {@link BMesh.addVertex} — создание вершины в топологии.
 * @see {@link BMEdge} — ребро между двумя вершинами.
 * @see {@link BMEdge.disk} — связи вокруг одной вершины.
 * @see {@link BMLoop.vert} — использование вершины в грани.
 *
 * @public
 */
export class BMVert {
  /**
   * Признак вершины при различении элементов {@link BMElement}.
   *
   * @see {@link BMElementKind.Vertex}
   */
  public readonly kind: BMElementKind.Vertex = BMElementKind.Vertex;

  /**
   * Устойчивый идентификатор вершины внутри {@link BMesh}.
   *
   * @remarks
   * За уникальность идентификаторов зарегистрированных
   * элементов отвечает владеющий экземпляр {@link BMesh}.
   *
   * Идентификатор сохраняется при изменении координат и перестановке элементов в коллекциях.
   *
   * @see {@link BMesh.getVertex} — получение вершины по ID.
   */
  public readonly id: number;

  /**
   * Внутреннее хранилище локальных координат.
   *
   * Каждое присваивание создаёт новый защищённый кортеж.
   */
  #position!: Readonly<BMPosition>;

  /**
   * Локальные координаты геометрической вершины.
   *
   * @remarks
   * Значение представлено кортежем `[x, y, z]`.
   * Каждая компонента должна быть конечным числом.
   *
   * При присваивании входной массив копируется,
   * поэтому его последующее изменение не влияет на координаты вершины.
   *
   * Возвращаемый кортеж защищён от изменения отдельных компонентов.
   * Для обновления положения необходимо присвоить новый кортеж целиком.
   *
   * Все связанные геометрические элементы продолжают ссылаться на тот же экземпляр вершины.
   *
   * @throws {@link Error} при передаче некорректного количества
   * координат или нечисловых значений.
   *
   * @example Смещение вершины вдоль оси X
   * ```ts
   * const [x, y, z] = vertex.position;
   *
   * vertex.position = [x + 1, y, z];
   * ```
   *
   * @see {@link BMPosition} — формат координат.
   */
  public get position(): Readonly<BMPosition> {
    return this.#position;
  }

  public set position(value: Readonly<BMPosition>) {
    // Создаём снимок входных координат.
    // Array.from также материализует пропуски в массиве.
    const snapshot = Array.from(value);

    // Проверяем все компоненты до замены текущего положения.
    if (snapshot.length !== 3 || !snapshot.every(Number.isFinite)) {
      throw new Error('Invalid position.');
    }

    // Защищаем сохранённый кортеж от изменения по индексу.
    this.#position = Object.freeze(snapshot as BMPosition);
  }

  /**
   * Одно из инцидентных рёбер вершины.
   *
   * @remarks
   * Используется как точка входа в disk cycle.
   * Остальные рёбра доступны через {@link BMEdge.disk}.
   *
   * Выбор начального ребра произволен и может изменяться
   * при выполнении топологических операций.
   *
   * Значение `null` означает, что вершина изолирована.
   *
   * Изменение этой ссылки выполняется операциями {@link BMesh}.
   *
   * @defaultValue `null`
   *
   * @see {@link BMVert.edges} — полный обход кольца.
   * @see {@link BMDiskLink} — структура связей.
   */
  declare readonly edge: BMEdge | null;

  /**
   * Создаёт экземпляр геометрической вершины.
   *
   * @remarks
   * Первоначально вершина изолирована и не имеет связанных с ней рёбер.
   *
   * Прямой вызов конструктора создаёт самостоятельный
   * экземпляр без регистрации в хранилище {@link BMesh}.
   *
   * Для создания вершины в составе топологии используйте
   * {@link BMesh.addVertex|addVertex()}.
   *
   * @param id - Идентификатор вершины.
   * @param position - Начальные локальные координаты.
   *
   * @throws {@link Error} при некорректных координатах.
   */
  public constructor(id: number, position: Readonly<BMPosition>) {
    this.id = id;

    // Используем сеттер для проверки и копирования координат.
    this.position = position;

    // Вершина ещё не подключена ни к одному ребру.
    bindLinks<BMVert>(this, { edge: null });
  }

  /**
   * Все рёбра, инцидентные вершине.
   *
   * @remarks
   * Обход начинается с {@link BMVert.edge|edge}.
   *
   * Для каждого ребра выбираются disk-связи, соответствующие
   * текущей вершине, после чего выполняется переход к `next`.
   *
   * На протяжении всего обхода исходная вершина остаётся
   * неизменной. Переход к противоположным концам рёбер
   * не выполняется.
   *
   * Порядок элементов соответствует структуре кольца
   * и не гарантирует пространственную сортировку.
   *
   * Каждый вызов создаёт новый массив и выполняет полный
   * обход кольца за O(k), где `k` — количество рёбер вершины.
   *
   * @returns Массив ссылок на инцидентные рёбра.
   * Для изолированной вершины возвращается пустой массив.
   *
   * @throws {@link Error} при некорректном замыкании кольца.
   *
   * @example Получение соседних вершин
   * ```ts
   * const neighbors = vertex.edges.map((edge) =>
   *   edge.a === vertex ? edge.b : edge.a);
   * ```
   *
   * @see {@link BMEdge.disk}
   * @see {@link BMVert.edge}
   */
  public get edges(): readonly BMEdge[] {
    return collectCycle(this.edge, (edge) => edge.disk(this).next);
  }
}
