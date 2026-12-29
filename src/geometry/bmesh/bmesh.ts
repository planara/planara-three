// Core
import { BMVert } from './bm-vert';
import { BMEdge } from './bm-edge';
import { BMFace } from './bm-face';
import { BMLoop } from './bm-loop';

// Helpers
import { links } from './links';
import { validateTopology } from './validation';

// Types
import { type BMElement, BMElementKind, type BMPosition, type BMUV } from '@/types/bmesh';

/**
 * Хранилище редактируемой полигональной топологии.
 *
 * @remarks
 * Управляет жизненным циклом геометрических элементов,
 * их идентификаторами и топологическими связями.
 *
 * Основными элементами структуры являются:
 *
 * - {@link BMVert} — геометрическая вершина.
 * - {@link BMEdge} — ребро между двумя вершинами.
 * - {@link BMFace} — полигональная грань.
 * - {@link BMLoop} — угол полигональной грани.
 *
 * Для представления связей используются три разновидности
 * двусвязных кольцевых списков.
 *
 * 1. **Disk cycle** объединяет рёбра одной вершины.
 * 2. **Loop cycle** определяет контур одной грани.
 * 3. **Radial cycle** объединяет использования одного ребра.
 *
 * Поддерживаются изолированные вершины, свободные рёбра,
 * грани с произвольным количеством углов и рёбра,
 * используемые более чем двумя гранями.
 *
 * Каждый экземпляр BMesh имеет независимое пространство
 * идентификаторов и собственные хранилища элементов.
 *
 * @example Создание двух граней с общим ребром
 * ```ts
 * const mesh = new BMesh();
 *
 * const a = mesh.addVertex([0, 0, 0]);
 * const b = mesh.addVertex([1, 0, 0]);
 * const c = mesh.addVertex([0, 1, 0]);
 * const d = mesh.addVertex([1, 1, 0]);
 *
 * const first = mesh.addFace([a, b, c]);
 * const second = mesh.addFace([b, d, c]);
 *
 * const shared = mesh.addEdge(b, c);
 *
 * console.log(shared.faces.length); // 2
 *
 * mesh.removeFace(first);
 *
 * console.log(shared.faces.length); // 1
 *
 * mesh.validate();
 * ```
 *
 * @see {@link BMesh.addVertex}
 * @see {@link BMesh.addEdge}
 * @see {@link BMesh.addFace}
 * @see {@link BMesh.validate}
 *
 * @public
 */
export class BMesh {
  /**
   * Следующий свободный идентификатор элемента.
   *
   * Вершины, рёбра, грани и углы используют общий счётчик.
   * Удаление элемента не возвращает его ID в оборот.
   */
  #nextId = 1;

  /**
   * Основное хранилище зарегистрированных вершин.
   *
   * Ключом является идентификатор вершины.
   */
  readonly #vertices = new Map<number, BMVert>();

  /**
   * Основное хранилище зарегистрированных рёбер.
   *
   * Содержит также свободные рёбра,
   * не используемые полигональными гранями.
   */
  readonly #edges = new Map<number, BMEdge>();

  /**
   * Основное хранилище зарегистрированных граней.
   *
   * Углы доступны через контуры соответствующих граней
   * и radial cycles используемых рёбер.
   */
  readonly #faces = new Map<number, BMFace>();

  /**
   * Дополнительный индекс рёбер по идентификаторам их концов.
   *
   * Для пар (a, b) и (b, a) формируется одинаковый ключ.
   *
   * Позволяет находить существующее ребро при создании
   * соседней грани без полного обхода коллекции рёбер.
   */
  readonly #edgesByVertices = new Map<string, BMEdge>();

  /**
   * Все зарегистрированные вершины топологии.
   *
   * @remarks
   * Каждый вызов создаёт новый массив ссылок
   * на существующие экземпляры {@link BMVert}.
   *
   * Изменение состава полученного массива не влияет
   * на внутреннее хранилище топологии.
   *
   * В результат включаются также изолированные вершины.
   *
   * @returns Массив зарегистрированных вершин.
   *
   * @see {@link BMesh.getVertex}
   * @see {@link BMesh.addVertex}
   */
  public get vertices(): readonly BMVert[] {
    return [...this.#vertices.values()];
  }

  /**
   * Все зарегистрированные рёбра топологии.
   *
   * @remarks
   * Возвращает новый массив ссылок на {@link BMEdge},
   * включая свободные рёбра без связанных граней.
   *
   * Каждое ребро присутствует в коллекции один раз
   * независимо от количества его использований в гранях.
   *
   * @returns Массив зарегистрированных рёбер.
   *
   * @see {@link BMesh.getEdge}
   * @see {@link BMesh.addEdge}
   */
  public get edges(): readonly BMEdge[] {
    return [...this.#edges.values()];
  }

  /**
   * Все зарегистрированные полигональные грани.
   *
   * @remarks
   * Каждая грань сохраняется в исходном полигональном виде
   * независимо от количества вершин её контура.
   *
   * Удалённые грани в результат не включаются.
   *
   * @returns Новый массив ссылок на грани.
   *
   * @see {@link BMesh.getFace}
   * @see {@link BMesh.addFace}
   * @see {@link BMesh.removeFace}
   */
  public get faces(): readonly BMFace[] {
    return [...this.#faces.values()];
  }

  /**
   * Возвращает вершину по её идентификатору.
   *
   * @param id - Идентификатор вершины.
   *
   * @returns Зарегистрированная вершина либо `undefined`,
   * если соответствующая запись отсутствует.
   *
   * @see {@link BMVert.id}
   */
  public getVertex(id: number): BMVert | undefined {
    return this.#vertices.get(id);
  }

  /**
   * Возвращает ребро по его идентификатору.
   *
   * @param id - Идентификатор ребра.
   *
   * @returns Зарегистрированное ребро либо `undefined`,
   * если соответствующая запись отсутствует.
   *
   * @see {@link BMEdge.id}
   */
  public getEdge(id: number): BMEdge | undefined {
    return this.#edges.get(id);
  }

  /**
   * Возвращает грань по её идентификатору.
   *
   * @param id - Идентификатор грани.
   *
   * @returns Зарегистрированная грань либо `undefined`,
   * если грань отсутствует или была удалена.
   *
   * @see {@link BMFace.id}
   */
  public getFace(id: number): BMFace | undefined {
    return this.#faces.get(id);
  }

  /**
   * Создаёт новую геометрическую вершину.
   *
   * @remarks
   * Вершина регистрируется в текущей топологии
   * и получает уникальный идентификатор.
   *
   * Первоначально вершина изолирована.
   * Её свойство {@link BMVert.edge|edge} равно `null`.
   *
   * Совпадение координат с существующей вершиной
   * не препятствует созданию нового экземпляра.
   *
   * @param position - Три локальные координаты вершины.
   *
   * @returns Зарегистрированная геометрическая вершина.
   *
   * @throws {@link Error} при некорректном количестве координат
   * или наличии не конечных чисел.
   *
   * @example
   * ```ts
   * const vertex = mesh.addVertex([1, 2, 3]);
   *
   * console.log(vertex.edges.length); // 0
   * ```
   *
   * @see {@link BMVert.position}
   * @see {@link BMesh.addEdge}
   */
  public addVertex(position: Readonly<BMPosition>): BMVert {
    // Сохраняем снимок входных данных до выделения ID.
    // Разреженные массивы будут содержать явные undefined.
    position = Array.from(position) as BMPosition;

    if (position.length !== 3 || !position.every(Number.isFinite))
      throw new Error('Vertex position must contain three finite numbers.');

    // Идентификатор выделяем после успешной проверки.
    const vertex = new BMVert(this.#nextId++, position);

    this.#vertices.set(vertex.id, vertex);

    return vertex;
  }

  /**
   * Создаёт ребро между двумя зарегистрированными вершинами.
   *
   * @remarks
   * Между одной парой вершин допускается одно ребро.
   *
   * При повторном вызове с той же парой вершин возвращается
   * уже зарегистрированный экземпляр, включая обратный
   * порядок передачи концов.
   *
   * Новое ребро подключается к disk cycles обеих вершин.
   * До использования в контуре грани оно остаётся свободным.
   *
   * @param a - Первый конец ребра.
   * @param b - Второй конец ребра.
   *
   * @returns Созданное или ранее зарегистрированное ребро.
   *
   * @throws {@link Error}, если одна из вершин принадлежит
   * другой топологии или отсутствует в хранилище.
   *
   * @throws {@link Error}, если обе ссылки ведут к одной вершине.
   *
   * @example Повторное получение существующего ребра
   * ```ts
   * const first = mesh.addEdge(a, b);
   * const second = mesh.addEdge(b, a);
   *
   * console.log(first === second); // true
   * ```
   *
   * @see {@link BMEdge.disk}
   * @see {@link BMVert.edges}
   */
  public addEdge(a: BMVert, b: BMVert): BMEdge {
    // Проверяем принадлежность обоих концов
    // текущему экземпляру топологии.
    this.#requireVertex(a);
    this.#requireVertex(b);

    if (a === b) throw new Error('An edge must connect two different vertices.');

    // Порядок концов не влияет на ключ поиска.
    const key = this.#getEdgeKey(a, b);

    const existing = this.#edgesByVertices.get(key);

    // Соседние грани должны использовать один экземпляр ребра.
    if (existing) return existing;

    const edge = new BMEdge(this.#nextId++, a, b);

    // Каждое ребро участвует в двух независимых кольцах.
    this.#appendDiskEdge(a, edge);
    this.#appendDiskEdge(b, edge);

    // Регистрируем один экземпляр в обоих индексах.
    this.#edges.set(edge.id, edge);
    this.#edgesByVertices.set(key, edge);

    return edge;
  }

  /**
   * Создаёт полигональную грань по упорядоченным вершинам.
   *
   * @remarks
   * Порядок вершин определяет последовательность обхода
   * и ориентацию создаваемой грани.
   *
   * Последняя вершина автоматически соединяется с первой.
   * Повторять первую вершину в конце массива не требуется.
   *
   * Отсутствующие рёбра создаются автоматически.
   * Существующие рёбра повторно используются.
   *
   * Для каждой вершины создаётся отдельный {@link BMLoop},
   * который подключается к контуру грани и radial cycle
   * соответствующего ребра.
   *
   * Входные вершины, UV и индекс материала проверяются
   * до создания элементов грани.
   *
   * Геометрическая плоскостность, самопересечение контура
   * и наличие совпадающих по координатам вершин
   * данным методом не проверяются.
   *
   * @param vertices - Как минимум три разные вершины
   * текущей топологии в порядке обхода контура.
   *
   * @param uvs - Текстурные координаты для каждого угла
   * в том же порядке, что и переданные вершины.
   *
   * @param materialIndex - Индекс слота материала.
   * По умолчанию используется `0`.
   *
   * @returns Зарегистрированная полигональная грань.
   *
   * @throws {@link Error}, если вершин недостаточно,
   * вершина повторяется или принадлежит другой топологии.
   *
   * @throws {@link Error} при некорректном индексе материала.
   *
   * @throws {@link Error} при несовпадении количества UV
   * с количеством вершин или некорректных координатах UV.
   *
   * @example Создание четырёхугольника с UV
   * ```ts
   * const face = mesh.addFace(
   *   [a, b, c, d],
   *   [
   *     [0, 0],
   *     [1, 0],
   *     [1, 1],
   *     [0, 1],
   *   ],
   *   1,
   * );
   * ```
   *
   * @see {@link BMFace.loops}
   * @see {@link BMLoop.uv}
   * @see {@link BMesh.removeFace}
   */
  public addFace(
    vertices: readonly BMVert[],
    uvs?: readonly Readonly<BMUV>[],
    materialIndex = 0,
  ): BMFace {
    // Создаём снимок массива до изменения хранилища.
    //
    // Array.from материализует пропущенные элементы,
    // которые могли бы быть проигнорированы через forEach.
    vertices = Array.from(vertices);

    // Контур должен содержать минимум три разных экземпляра.
    // Повтор первой вершины в конце также считается повтором.
    if (vertices.length < 3 || new Set(vertices).size !== vertices.length)
      throw new Error('A face must contain at least three distinct vertices.');

    // Проверяем весь контур до создания первого ребра.
    // Ошибка в последней вершине не должна оставлять
    // частично построенную грань.
    for (const vertex of vertices) {
      this.#requireVertex(vertex);
    }

    if (!Number.isSafeInteger(materialIndex) || materialIndex < 0)
      throw new Error('Material index must be a non-negative safe integer.');

    if (uvs !== undefined) {
      // Копируем внешний массив и каждый вложенный кортеж.
      uvs = Array.from(uvs, (uv) => Array.from(uv) as BMUV);

      // Каждый угол должен получить собственную пару UV.
      if (uvs.length !== vertices.length) throw new Error('UV count must match vertex count.');

      for (const uv of uvs) {
        if (uv.length !== 2 || !uv.every(Number.isFinite))
          throw new Error('Each UV must contain two finite numbers.');
      }
    }

    // Все входные данные проверены.
    // Создаём грань с пока ещё отсутствующим контуром.
    const face = new BMFace(this.#nextId++, materialIndex);

    // Создаём по одному углу для каждой вершины.
    const loops = vertices.map((vertex, index) => {
      // Остаток от деления обеспечивает переход
      // от последней вершины обратно к первой.
      const nextVertex = vertices[(index + 1) % vertices.length]!;

      // Получаем существующее ребро либо создаём новое.
      const edge = this.addEdge(vertex, nextVertex);

      return new BMLoop(this.#nextId++, vertex, edge, face, uvs?.[index] ?? [0, 0]);
    });

    // После создания всех углов можно соединить их
    // в замкнутое двусвязное кольцо.
    loops.forEach((loop, index) => {
      // Следующий угол контура.
      links(loop).next = loops[(index + 1) % loops.length]!;

      // Предыдущий угол контура.
      // При index === 0 переходим к последнему углу.
      links(loop).prev = loops[(index + loops.length - 1) % loops.length]!;

      // Регистрируем использование ребра текущей гранью.
      this.#appendRadialLoop(loop.edge, loop);
    });

    // Сохраняем начальный угол построенного контура.
    links(face).loop = loops[0]!;

    // Регистрируем грань после завершения построения связей.
    this.#faces.set(face.id, face);

    return face;
  }

  /**
   * Удаляет полигональную грань из топологии.
   *
   * @remarks
   * Каждый угол удаляемой грани отсоединяется
   * от radial cycle соответствующего ребра.
   *
   * Вершины и рёбра остаются зарегистрированными.
   * Общие рёбра сохраняют использования соседними гранями.
   *
   * Если ребро потеряло последнее использование,
   * его свойство {@link BMEdge.loop|loop} становится `null`.
   *
   * У удалённой грани также очищается точка входа
   * {@link BMFace.loop|loop}.
   *
   * Время выполнения составляет O(k), где `k` —
   * количество углов удаляемой грани.
   *
   * @param face - Зарегистрированная грань текущей топологии.
   *
   * @throws {@link Error}, если грань принадлежит другому мешу,
   * уже удалена или её контур некорректно замкнут.
   *
   * @example
   * ```ts
   * mesh.removeFace(face);
   *
   * console.log(mesh.getFace(face.id)); // undefined
   * console.log(face.loop); // null
   * ```
   *
   * @see {@link BMesh.addFace}
   * @see {@link BMEdge.loops}
   */
  public removeFace(face: BMFace): void {
    // Проверка принадлежности грани текущей топологии.
    //
    // Если грань отсутствует в хранилище или найденный
    // экземпляр отличается, она уже удалена либо принадлежит
    // другому экземпляру BMesh.
    this.#assert(this.#faces.get(face.id) === face, 'Foreign/deleted face.');

    // Отсоединяем каждый угол удаляемой грани
    // от radial cycle соответствующего ребра.
    //
    // Использования этих рёбер другими гранями сохраняются.
    for (const loop of face.loops) this.#removeRadialLoop(loop);

    // После отсоединения всех углов очищаем
    // точку входа в контур удалённой грани.
    links(face).loop = null;

    // Исключаем грань из зарегистрированных элементов.
    this.#faces.delete(face.id);
  }

  /**
   * Возвращает уникальные вершины переданных элементов.
   *
   * @remarks
   * Делегирует выполнение методу {@link BMesh.collectVertices}.
   * Сохранён для совместимости с предыдущей реализацией API.
   *
   * @param elements - Исходные геометрические элементы.
   *
   * @returns Массив уникальных вершин.
   *
   * @see {@link BMesh.collectVertices}
   */
  public selectedVertices(elements: Iterable<BMElement>): BMVert[] {
    return this.collectVertices(elements);
  }

  /**
   * Собирает уникальные вершины геометрических элементов.
   *
   * @remarks
   * Для каждого вида элемента используется соответствующий
   * способ получения геометрических вершин.
   *
   * - {@link BMVert} добавляется непосредственно.
   * - {@link BMEdge} предоставляет оба конца.
   * - {@link BMFace} предоставляет вершины своего контура.
   *
   * Повторные ссылки исключаются по идентичности экземпляров.
   * Порядок результата соответствует первому появлению
   * каждой вершины при обходе входной последовательности.
   *
   * Метод принимает любую итерируемую коллекцию,
   * включая массивы, множества и генераторы.
   *
   * @param elements - Геометрические элементы текущего меша.
   *
   * @returns Новый массив уникальных вершин.
   *
   * @throws {@link Error}, если переданный элемент отсутствует
   * в текущей топологии или принадлежит другому мешу.
   *
   * @example Получение вершин двух смежных граней
   * ```ts
   * const vertices = mesh.collectVertices([
   *   firstFace,
   *   secondFace,
   * ]);
   * ```
   *
   * @see {@link BMElement}
   * @see {@link BMElementKind}
   */
  public collectVertices(elements: Iterable<BMElement>): BMVert[] {
    // Set исключает повторное добавление общих вершин.
    const result = new Set<BMVert>();

    for (const element of elements) {
      if (element.kind === BMElementKind.Vertex) {
        // Вершина уже является искомым элементом.
        this.#requireVertex(element);

        result.add(element);
      } else if (element.kind === BMElementKind.Edge) {
        // Проверяем принадлежность ребра перед
        // использованием его концевых вершин.
        this.#assert(this.#edges.get(element.id) === element, 'Foreign/deleted edge.');

        result.add(element.a);
        result.add(element.b);
      } else {
        // Проверяем принадлежность грани текущей топологии.
        this.#assert(this.#faces.get(element.id) === element, 'Foreign/deleted face.');

        // Добавляем все вершины контура грани.
        element.vertices.forEach((vertex) => {
          result.add(vertex);
        });
      }
    }

    return [...result];
  }

  /**
   * Проверяет согласованность топологии.
   *
   * @remarks
   * Выполняет последовательную проверку зарегистрированных
   * элементов и взаимосвязей между ними.
   *
   * Проверяются:
   *
   * - корректность координат вершин
   * - принадлежность концов рёбер текущей топологии
   * - соответствие дополнительного индекса рёбер
   * - минимальное количество и уникальность вершин грани
   * - корректность индексов материалов и UV
   * - соответствие рёбер последовательным вершинам контура
   * - состав disk cycles и radial cycles
   * - взаимность прямых и обратных ссылок
   *
   * Ожидаемые связи восстанавливаются независимо
   * от фактической структуры кольцевых списков.
   *
   * Проверка не охватывает самопересечения полигонов,
   * плоскостность граней, совпадение координат разных
   * вершин и пространственные пересечения поверхностей.
   *
   * Полный обход предназначен преимущественно для диагностики
   * состояния топологии и проверки результатов операций.
   *
   * @throws {@link Error} при первом обнаруженном нарушении.
   * Сообщение содержит имя правила и описание ошибки.
   *
   * @example
   * ```ts
   * try {
   *   mesh.validate();
   * } catch (error) {
   *   console.error(error);
   * }
   * ```
   */
  public validate(): void {
    // Передаём правилам представление текущих хранилищ.
    // Копирование всех коллекций для проверки не требуется.
    validateTopology({
      vertices: this.#vertices,
      edges: this.#edges,
      faces: this.#faces,
      edgesByVertices: this.#edgesByVertices,

      // Сохраняем единый способ проверки принадлежности
      // вершины и формирования ключа ребра.
      requireVertex: (vertex) => this.#requireVertex(vertex),

      getEdgeKey: (a, b) => this.#getEdgeKey(a, b),
    });
  }

  /**
   * Формирует симметричный ключ ребра по его концам.
   *
   * @remarks
   * Идентификатор меньшей вершины всегда располагается первым.
   * Пары (a, b) и (b, a) формируют одинаковый ключ.
   *
   * Используются идентификаторы вершин, поэтому совпадение
   * пространственных координат не объединяет разные элементы.
   *
   * @param a - Первый конец ребра.
   * @param b - Второй конец ребра.
   *
   * @returns Ключ дополнительного индекса рёбер.
   */
  #getEdgeKey(a: BMVert, b: BMVert): string {
    return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
  }

  /**
   * Проверяет принадлежность вершины текущему экземпляру BMesh.
   *
   * @remarks
   * Проверяется одновременно наличие записи по ID
   * и ссылочная идентичность найденного экземпляра.
   *
   * В другом экземпляре BMesh может существовать
   * вершина с таким же идентификатором.
   *
   * @param vertex - Проверяемая вершина.
   *
   * @throws {@link Error}, если вершина отсутствует
   * или принадлежит другой топологии.
   */
  #requireVertex(vertex: BMVert): void {
    if (!vertex || this.#vertices.get(vertex.id) !== vertex)
      throw new Error('The vertex does not belong to this BMesh.');
  }

  /**
   * Подключает ребро к кольцу инцидентных рёбер вершины.
   *
   * @remarks
   * Каждое ребро участвует в двух независимых disk cycles.
   * Переданная вершина определяет изменяемую структуру связей.
   *
   * Если вершина изолирована, создаётся кольцо из одного ребра.
   *
   * В существующее кольцо ребро вставляется между последним
   * и первым элементами без изменения точки входа.
   *
   * Операция выполняется за O(1).
   *
   * @param vertex - Вершина, в кольцо которой добавляется ребро.
   * @param edge - Подключаемое ребро.
   */
  #appendDiskEdge(vertex: BMVert, edge: BMEdge): void {
    // Выбираем изменяемые связи для конкретного конца ребра.
    const link = links(edge.disk(vertex));

    // Получаем текущую точку входа в disk cycle.
    const first = vertex.edge;

    if (first === null) {
      // Подключаемое ребро становится единственным
      // элементом двусвязного кольца.
      link.next = edge;
      link.prev = edge;

      links(vertex).edge = edge;

      return;
    }

    // В кольцевом списке предыдущим элементом
    // относительно первого является последний.
    const last = first.disk(vertex).prev;

    // Устанавливаем соседей нового ребра.
    link.prev = last;
    link.next = first;

    // Обновляем ссылки существующих элементов кольца.
    links(last.disk(vertex)).next = edge;
    links(first.disk(vertex)).prev = edge;
  }

  /**
   * Подключает угол грани к radial cycle ребра.
   *
   * @remarks
   * Каждое использование ребра в контуре грани
   * представлено отдельным экземпляром BMLoop.
   *
   * Если ребро ранее не использовалось, угол становится
   * единственным элементом radial cycle.
   *
   * При наличии существующего кольца угол вставляется
   * между последним и первым элементами.
   *
   * Операция выполняется за O(1).
   *
   * @param edge - Ребро, используемое углом.
   * @param loop - Подключаемый угол грани.
   */
  #appendRadialLoop(edge: BMEdge, loop: BMLoop): void {
    const first = edge.loop;

    if (first === null) {
      // Ребро впервые используется в контуре грани.
      links(loop).radialNext = loop;
      links(loop).radialPrev = loop;
      links(edge).loop = loop;

      return;
    }

    // Получаем последнее использование ребра.
    const last = first.radialPrev;

    // Подключаем новый угол к существующим соседям.
    links(loop).radialPrev = last;
    links(loop).radialNext = first;

    // Замыкаем кольцо с учётом нового элемента.
    links(last).radialNext = loop;
    links(first).radialPrev = loop;
  }

  /**
   * Отсоединяет ребро от disk cycle одной вершины.
   *
   * @remarks
   * Операция изменяет связи только относительно
   * переданной вершины.
   *
   * Второй конец ребра сохраняет собственную структуру
   * disk-связей до отдельного отсоединения.
   *
   * Если удаляемое ребро являлось точкой входа,
   * она переносится на следующий элемент кольца.
   *
   * При удалении последнего ребра вершина становится
   * изолированной.
   *
   * Операция выполняется за O(1).
   *
   * @param v - Вершина, кольцо которой изменяется.
   * @param e - Отсоединяемое ребро.
   */
  #removeDiskEdge(v: BMVert, e: BMEdge): void {
    const d = links(e.disk(v));

    if (d.next === e) {
      // Кольцо состояло из одного ребра.
      // После отсоединения точка входа отсутствует.
      links(v).edge = null;
    } else {
      // Соединяем соседей в обход удаляемого ребра.
      links(d.prev.disk(v)).next = d.next;
      links(d.next.disk(v)).prev = d.prev;

      // Сохраняем доступ к оставшейся части кольца.
      if (v.edge === e) links(v).edge = d.next;
    }

    // Возвращаем отсоединённую структуру связей
    // в состояние одноэлементного кольца.
    d.next = d.prev = e;
  }

  /**
   * Отсоединяет угол грани от radial cycle его ребра.
   *
   * @remarks
   * Используется при удалении грани и перестройке
   * топологических связей.
   *
   * Остальные использования ребра сохраняются.
   *
   * Если отсоединяемый угол являлся единственным
   * использованием ребра, ребро становится свободным.
   *
   * Связи контура грани `next` и `prev` данной операцией
   * не изменяются.
   *
   * Операция выполняется за O(1).
   *
   * @param loop - Отсоединяемый угол грани.
   */
  #removeRadialLoop(loop: BMLoop): void {
    const edge = loop.edge;

    if (loop.radialNext === loop) {
      // Удаляется последнее использование ребра.
      links(edge).loop = null;
    } else {
      // Соединяем соседние использования ребра
      // в обход отсоединяемого угла.
      links(loop.radialPrev).radialNext = loop.radialNext;

      links(loop.radialNext).radialPrev = loop.radialPrev;

      // Если удаляется точка входа, переносим её
      // на следующий угол оставшегося кольца.
      if (edge.loop === loop) {
        links(edge).loop = loop.radialNext;
      }
    }

    // Отсоединенный угол больше не должен удерживать
    // radial-ссылки на соседние использования ребра.
    links(loop).radialNext = links(loop).radialPrev = loop;
  }

  /**
   * Проверяет выполнение внутреннего инварианта топологии.
   *
   * @param condition - Проверяемое условие.
   * @param message - Описание нарушения.
   *
   * @throws {@link Error}, если условие не выполняется.
   */
  #assert(condition: boolean, message: string): void {
    if (!condition) throw new Error(`Invalid BMesh: ${message}`);
  }
}
