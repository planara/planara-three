// Core
import { BMVert } from './bm-vert';
import { BMEdge } from './bm-edge';
import { BMFace } from './bm-face';
import { BMLoop } from './bm-loop';
// Types
import { type BMElement, BMElementKind, type BMPosition, type BMUV } from '@/types/bmesh';

/**
 * Полигональная сетка из вершин, рёбер и граней.
 *
 * @remarks
 * Экземпляр владеет вершинами, рёбрами и гранями. Углы доступны через
 * {@link BMFace.loops} в порядке обхода грани и через {@link BMEdge.loops}
 * в порядке обхода использований ребра. Принадлежность элемента определяется
 * по зарегистрированному объекту. Разные меши могут выдавать одинаковые `ID`.
 *
 * Каждой неупорядоченной паре вершин соответствует не более одного ребра.
 * Грани с общей стороной используют одно ребро, а для каждого вхождения
 * ребра в контур создаётся отдельный угол {@link BMLoop}.
 *
 * @example
 * Две грани используют общее ребро в противоположных направлениях.
 *
 * ```ts
 * const mesh = new BMesh();
 * const a = mesh.addVertex([0, 0, 0]);
 * const b = mesh.addVertex([1, 0, 0]);
 * const c = mesh.addVertex([0, 1, 0]);
 * const d = mesh.addVertex([1, 1, 0]);
 *
 * const first = mesh.addFace([a, b, c]);
 * mesh.addFace([b, d, c]);
 * const shared = mesh.addEdge(b, c);
 * mesh.removeFace(first);
 * // shared.faces содержит вторую грань.
 * mesh.validate();
 * ```
 *
 * @public
 */
export class BMesh {
  /**
   * Следующий `ID` для вершины, ребра, грани или угла.
   * Все четыре вида элементов используют один счётчик в пределах экземпляра.
   */
  private _nextId = 1;

  /** Все вершины этой топологии по их `ID` */
  private readonly _vertices = new Map<number, BMVert>();

  /** Все рёбра этой топологии по их `ID` */
  private readonly _edges = new Map<number, BMEdge>();

  /** Все грани этой топологии по их `ID` */
  private readonly _faces = new Map<number, BMFace>();

  /**
   * Индекс для поиска ребра по двум концам.
   *
   * @remarks
   * Ключ составляется из `ID` вершин в порядке возрастания.
   *
   * Это позволяет соседним граням использовать одно общее ребро.
   *
   * Map хранит ссылки на те же {@link BMEdge}, что и {@link this._edges|_edges}.
   * Дополнительные экземпляры рёбер здесь не создаются.
   *
   * Метод {@link BMesh.addEdge|addEdge()} использует его для повторного доступа к общему ребру.
   */
  private readonly _edgesByVertices = new Map<string, BMEdge>();

  /**
   * Все вершины топологии.
   *
   * @returns Новый массив со ссылками на существующие объекты.
   * Для поиска по `ID` используется {@link BMesh.getVertex|getVertex()}.
   *
   * @remarks
   * Индекс в этом массиве не является идентификатором вершины.
   */
  public get vertices(): readonly BMVert[] {
    return [...this._vertices.values()];
  }

  /**
   * Рёбра, зарегистрированные на момент чтения, включая рёбра без граней.
   *
   * @returns Новый массив ссылок на существующие рёбра.
   */
  public get edges(): readonly BMEdge[] {
    return [...this._edges.values()];
  }

  /**
   * Грани, зарегистрированные на момент чтения.
   *
   * @returns Новый массив ссылок на существующие грани.
   */
  public get faces(): readonly BMFace[] {
    return [...this._faces.values()];
  }

  /**
   * Ищет вершину в текущем {@link BMesh}.
   *
   * @param id - Идентификатор вершины.
   *
   * @returns Зарегистрированная вершина или `undefined`.
   */
  public getVertex(id: number): BMVert | undefined {
    return this._vertices.get(id);
  }

  /**
   * Ищет ребро в текущем {@link BMesh}.
   *
   * @param id - Идентификатор ребра.
   *
   * @returns Зарегистрированное ребро или `undefined`.
   */
  public getEdge(id: number): BMEdge | undefined {
    return this._edges.get(id);
  }

  /**
   * Ищет грань в текущем {@link BMesh}.
   *
   * @param id - Идентификатор грани.
   *
   * @returns Зарегистрированная грань или `undefined`, в том числе после её удаления.
   */
  public getFace(id: number): BMFace | undefined {
    return this._faces.get(id);
  }

  /**
   * Создаёт и регистрирует изолированную вершину.
   *
   * @remarks
   * Каждый вызов выдаёт отдельный объект, даже если вершина с такими
   * координатами уже существует. Исходный кортеж копируется.
   *
   * @param position - Три локальные координаты вершины.
   *
   * @returns Новая вершина с пустым кольцом рёбер.
   *
   * @throws {@link Error}, если длина кортежа отличается от трёх или координата не конечна.
   */
  public addVertex(position: BMPosition): BMVert {
    // В координатах нельзя хранить NaN и Infinity:
    // дальнейшие геометрические вычисления с ними не корректны
    if (position.length !== 3 || !position.every(Number.isFinite))
      throw new Error('Vertex position must contain three finite numbers.');

    const vertex = new BMVert(this._nextId++, position);
    this._vertices.set(vertex.id, vertex);

    return vertex;
  }

  /**
   * Возвращает общее ребро двух вершин, при необходимости создавая его.
   *
   * @remarks
   * Вызовы с парами `(a, b)` и `(b, a)` возвращают один объект.
   * Новое ребро включается в два независимых кольца, по одному для каждого
   * конца. Эти кольца доступны через {@link BMEdge.disk|disk}.
   *
   * @param a - Первый конец ребра.
   * @param b - Второй конец ребра.
   *
   * @returns Зарегистрированное ребро между переданными вершинами.
   *
   * @throws {@link Error}, если вершина отсутствует в текущем {@link BMesh} или оба конца — один объект.
   */
  public addEdge(a: BMVert, b: BMVert): BMEdge {
    // Оба конца должны принадлежать именно этой топологии
    this._requireVertex(a);
    this._requireVertex(b);

    // Ребро должно состоять из двух разных вершин
    if (a === b) throw new Error('An edge must connect two different vertices.');

    // Для AB и BA получится одинаковый ключ
    const key = this._getEdgeKey(a, b);
    const existing = this._edgesByVertices.get(key);

    // Если ребро уже зарегистрировано в топологии,
    // то возвращается уже ранее созданное, а новое не добавляется
    if (existing) return existing;

    const edge = new BMEdge(this._nextId++, a, b);

    // Одно ребро должно появиться в двух независимых кольцах:
    // - среди рёбер вершины a
    // - среди рёбер вершины b
    this._appendDiskEdge(a, edge);
    this._appendDiskEdge(b, edge);

    // Сохраняем ребро в основной коллекции и поисковом индексе
    this._edges.set(edge.id, edge);
    this._edgesByVertices.set(key, edge);

    return edge;
  }

  /**
   * Создаёт грань по упорядоченному контуру вершин.
   *
   * @remarks
   * Последняя вершина соединяется с первой автоматически.
   * Порядок входных вершин задаёт направление обхода через {@link BMLoop.next}.
   * Для каждого угла создаётся свой {@link BMLoop}, в том числе при общем ребре с другой гранью.
   * Проверка касается структуры входа. Плоскостность, самопересечения и площадь полигона здесь не вычисляются.
   *
   * @param vertices - Как минимум три разные вершины этого меша в порядке обхода.
   * @param uvs - По одной паре `UV` на угол в порядке вершин. По умолчанию у каждого угла `[0, 0]`.
   * @param materialIndex - Индекс слота материала. По умолчанию `0`.
   *
   * @returns Грань с замкнутым контуром и зарегистрированными рёбрами.
   *
   * @throws {@link Error}, если вершин недостаточно, вершина повторяется или принадлежит другому мешу.
   * @throws {@link Error}, если индекс материала не является неотрицательным безопасным целым.
   * @throws {@link Error}, если количество `UV` отличается от количества вершин или пара `UV` не содержит ровно два конечных числа.
   */
  public addFace(vertices: readonly BMVert[], uvs?: readonly BMUV[], materialIndex = 0): BMFace {
    // В контуре должно быть минимум три разных объекта BMVert
    //
    // Повтор первой вершины в конце тоже считается повтором:
    // вместо [a, b, c, a] нужно передавать [a, b, c]
    if (vertices.length < 3 || new Set(vertices).size !== vertices.length)
      throw new Error('A face must contain at least three distinct vertices.');

    // Проверяем весь вход до создания рёбер и углов,
    // чтобы неверные параметры не оставили частично созданную грань
    vertices.forEach((vertex) => this._requireVertex(vertex));

    if (!Number.isSafeInteger(materialIndex) || materialIndex < 0)
      throw new Error('Material index must be a non-negative safe integer.');

    if (uvs !== undefined) {
      if (uvs.length !== vertices.length) throw new Error('UV count must match vertex count.');

      for (const uv of uvs) {
        if (uv.length !== 2 || !uv.every(Number.isFinite))
          throw new Error('Each UV must contain two finite numbers.');
      }
    }

    // Пока это только объект грани без подключённого контура
    const face = new BMFace(this._nextId++, materialIndex);

    // Создаём по одному углу на каждую вершину контура
    const loops = vertices.map((vertex, index) => {
      // Замыкание контура грани из вершин
      // Для последней вершины следующей становится первая
      const nextVertex = vertices[(index + 1) % vertices.length]!;

      // Находим или создаём ребро между соседними вершинами
      const edge = this.addEdge(vertex, nextVertex);

      return new BMLoop(this._nextId++, vertex, edge, face, uvs?.[index] ?? [0, 0]);
    });

    // Теперь все углы существуют и их можно соединить
    loops.forEach((loop, index) => {
      // Следующий угол в этой же грани
      loop.next = loops[(index + 1) % loops.length]!;

      // Предыдущий угол
      loop.prev = loops[(index + loops.length - 1) % loops.length]!;

      // Подключаем угол к списку использований его ребра
      //
      // Если ребро уже принадлежит соседней грани, у него появится ещё один BMLoop в radial cycle
      this._appendRadialLoop(loop.edge, loop);
    });

    // Сохраняем точку входа в готовый контур
    face.loop = loops[0]!;

    this._faces.set(face.id, face);

    return face;
  }

  /**
   * Удаляет грань и отсоединяет её углы от радиальных колец рёбер.
   *
   * @remarks
   * Рёбра и вершины остаются зарегистрированными.
   * Общее ребро сохраняет использования соседними гранями.
   * У ребра, потерявшего последний угол, {@link BMEdge.loop} становится равным `null`.
   * У удалённой грани {@link BMFace.loop} также сбрасывается в `null`.
   *
   * @param face - Зарегистрированная грань этого меша.
   *
   * @throws {@link Error}, если грань чужая, уже удалена или обход её контура
   * повторно встретил угол до возврата к начальному.
   */
  removeFace(face: BMFace): void {
    // Проверка принадлежности грани этой топологии
    // Если грань не была найдена, то она либо уже удалена, либо не принадлежит этой топологии
    this._assert(this._faces.get(face.id) === face, 'Foreign/deleted face.');

    // Отсоединение грани от каждого ребра её контура
    // Каждый loop представляет одно использование ребра этой гранью
    for (const l of face.loops) this._removeRadialLoop(l);

    // После отсоединения всех углов очищаем точку входа в контур грани
    face.loop = null;

    // Удаление грани из текущего набора в этой топологии
    this._faces.delete(face.id);
  }

  /** Собирает уникальные вершины для общего преобразования выделения. */
  selectedVertices(elements: Iterable<BMElement>): BMVert[] {
    const result = new Set<BMVert>();

    for (const element of elements) {
      if (element.kind === BMElementKind.Vertex) {
        // Проверка принадлежности вершины текущей топологии
        this._requireVertex(element);
        result.add(element);
      } else if (element.kind === BMElementKind.Edge) {
        // Проверка принадлежности ребра текущей топологии
        if (this._edges.get(element.id) !== element) throw new Error('Foreign/deleted edge');

        // Добавление обоих концов ребра в результирующий массив
        result.add(element.a);
        result.add(element.b);
      } else {
        // Проверка принадлежности грани текущей топологии
        this._assert(this._faces.get(element.id) === element, 'Foreign/deleted face.');

        // Добавление всех вершин грани в результирующий массив
        element.vertices.forEach((v) => result.add(v));
      }
    }
    return [...result];
  }

  /**
   * Проверяет согласованность зарегистрированных элементов и их связей.
   *
   * @remarks
   * Для каждой вершины ожидаемые рёбра определяются по концам всех
   * зарегистрированных рёбер. Для каждого ребра ожидаемые углы собираются
   * из контуров граней. Эти множества сравниваются с фактическими кольцами
   * {@link BMVert.edges} и {@link BMEdge.loops}.
   *
   * Проверяются также индекс рёбер по концам, взаимность прямых и обратных
   * ссылок, принадлежность углов граням, соответствие ребра соседним вершинам
   * контура, координаты, UV и индексы материалов. Полный обход предназначен
   * для тестов и отладки операций. Геометрические пересечения, плоскостность
   * и совпадения координат разных вершин находятся за пределами проверки.
   *
   * @throws {@link Error} при первом обнаруженном нарушении.
   */
  public validate(): void {
    // Сначала независимо собираем ожидаемый состав связей.
    //
    // Для вершины он определяется концами всех рёбер.
    // Для ребра — углами всех граней.
    //
    // Затем сравним ожидаемые связи с тем,
    // что действительно доступно через кольцевые списки.
    const expectedEdges = new Map<BMVert, Set<BMEdge>>();
    const expectedLoops = new Map<BMEdge, Set<BMLoop>>();

    for (const vertex of this._vertices.values()) {
      this._assert(
        vertex.position.length === 3 && vertex.position.every(Number.isFinite),
        'Invalid vertex position.',
      );

      expectedEdges.set(vertex, new Set());
    }

    // Проверяем рёбра и собираем ожидаемые связи вершин
    for (const edge of this._edges.values()) {
      this._requireVertex(edge.a);
      this._requireVertex(edge.b);

      this._assert(edge.a !== edge.b, 'An edge connects a vertex to itself.');

      this._assert(
        this._edgesByVertices.get(this._getEdgeKey(edge.a, edge.b)) === edge,
        'Edge lookup does not match endpoints.',
      );

      // Эти записи существуют: обе вершины уже проверены
      // и были добавлены в expectedEdges первым циклом.
      expectedEdges.get(edge.a)!.add(edge);
      expectedEdges.get(edge.b)!.add(edge);

      expectedLoops.set(edge, new Set());
    }

    this._assert(this._edgesByVertices.size === this._edges.size, 'Edge lookup size mismatch.');

    // Проверяем контуры граней и собираем ожидаемые radial-связи.
    for (const face of this._faces.values()) {
      const loops = face.loops;

      this._assert(loops.length >= 3, 'A face has fewer than three corners.');

      this._assert(
        new Set(loops.map((loop) => loop.vert)).size === loops.length,
        'A face repeats a vertex.',
      );

      this._assert(
        Number.isSafeInteger(face.materialIndex) && face.materialIndex >= 0,
        'Invalid material index.',
      );

      for (const loop of loops) {
        this._requireVertex(loop.vert);

        this._assert(
          this._edges.get(loop.edge.id) === loop.edge,
          'A loop references a foreign edge.',
        );

        this._assert(loop.face === face, 'A loop references the wrong face.');

        // Если из текущего угла перейти вперёд и затем назад, мы должны получить тот же объект
        this._assert(
          loop.next.prev === loop && loop.prev.next === loop,
          'Face cycle links are not reciprocal.',
        );

        const { a, b } = loop.edge;
        const start = loop.vert;
        const end = loop.next.vert;

        // Ребро обязано соединять текущую вершину контура со следующей
        this._assert(
          (a === start && b === end) || (b === start && a === end),
          'A loop edge does not connect its contour vertices.',
        );

        this._assert(loop.uv.length === 2 && loop.uv.every(Number.isFinite), 'Invalid corner UV.');

        expectedLoops.get(loop.edge)!.add(loop);
      }
    }

    // Сравниваем фактические disk cycles с ожидаемыми
    for (const vertex of this._vertices.values()) {
      const actual = vertex.edges;
      const expected = expectedEdges.get(vertex)!;

      // В кольце не должно быть пропущенных или посторонних рёбер
      this._assert(
        actual.length === expected.size && actual.every((edge) => expected.has(edge)),
        'Disk cycle does not match incident edges.',
      );

      for (const edge of actual) {
        const link = edge.disk(vertex);

        this._assert(
          link.next.disk(vertex).prev === edge && link.prev.disk(vertex).next === edge,
          'Disk cycle links are not reciprocal.',
        );
      }
    }

    // Сравниваем фактические radial cycles с ожидаемыми.
    for (const edge of this._edges.values()) {
      const actual = edge.loops;
      const expected = expectedLoops.get(edge)!;

      this._assert(
        actual.length === expected.size && actual.every((loop) => expected.has(loop)),
        'Radial cycle does not match face corners.',
      );

      for (const loop of actual) {
        this._assert(loop.edge === edge, 'A radial loop references the wrong edge.');

        this._assert(
          loop.radialNext.radialPrev === loop && loop.radialPrev.radialNext === loop,
          'Radial cycle links are not reciprocal.',
        );
      }
    }
  }

  /**
   * Формирует одинаковый ключ для пар (a, b) и (b, a).
   *
   * Используются `ID` вершин, а не их координаты.
   * Разные вершины с одинаковыми координатами остаются разными.
   */
  private _getEdgeKey(a: BMVert, b: BMVert): string {
    return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
  }

  /**
   * Проверяет принадлежность вершины этой топологии.
   *
   * Одной проверки `ID` недостаточно:
   * в другом `BMesh` может существовать вершина с таким же `ID`.
   *
   * Поэтому сравниваем и `ID`, и сам объект по ссылке.
   */
  private _requireVertex(vertex: BMVert): void {
    if (this._vertices.get(vertex.id) !== vertex)
      throw new Error('The vertex does not belong to this BMesh.');
  }

  /**
   * Вставляет новое ребро в disk cycle одной вершины.
   *
   * Вызывается отдельно для каждого конца ребра.
   *
   * Предусловие:
   * ребро ещё не подключено к disk cycle этой вершины.
   */
  private _appendDiskEdge(vertex: BMVert, edge: BMEdge): void {
    // Получаем связи именно для рассматриваемого конца ребра
    const link = edge.disk(vertex);
    const first = vertex.edge;

    // У вершины пока нет рёбер.
    // Создаём кольцо из одного элемента.
    if (first === null) {
      link.next = edge;
      link.prev = edge;

      // Теперь через vertex.edge можно войти в это кольцо.
      vertex.edge = edge;

      return;
    }

    // В двусвязном кольце предыдущий элемент первого —
    // это последний элемент текущего обхода.
    const last = first.disk(vertex).prev;

    // Вставляем новое ребро между last и first
    //
    // Для этого нужны четыре согласованные ссылки:
    // 1. новое ребро знает предыдущий элемент;
    // 2. новое ребро знает следующий элемент;
    // 3. предыдущий элемент указывает вперёд на новое ребро;
    // 4. следующий элемент указывает назад на новое ребро.
    link.prev = last;
    link.next = first;

    last.disk(vertex).next = edge;
    first.disk(vertex).prev = edge;

    // vertex.edge менять не нужно:
    // прежняя точка входа всё ещё ведёт в полное кольцо.
  }

  /**
   * Вставляет угол в radial cycle его ребра.
   *
   * Это означает, что ещё одна грань использует данное ребро.
   *
   * Предусловия:
   * - loop.edge === edge;
   * - loop ещё не подключён к radial cycle.
   */
  private _appendRadialLoop(edge: BMEdge, loop: BMLoop): void {
    const first = edge.loop;

    // Ребро ещё не использовалось ни одной гранью.
    // Создаём одноэлементный radial cycle.
    if (first === null) {
      loop.radialNext = loop;
      loop.radialPrev = loop;

      edge.loop = loop;

      return;
    }

    // Вставляем угол перед первым элементом кольца.
    // Алгоритм аналогичен вставке ребра в disk cycle,
    // только используются radial-ссылки.
    const last = first.radialPrev;

    loop.radialPrev = last;
    loop.radialNext = first;

    last.radialNext = loop;
    first.radialPrev = loop;
  }

  /**
   * Отсоединяет ребро `e` от кольца рёбер вокруг вершины `v` (disk cycle).
   *
   * У ребра две конечные вершины, и для каждой оно хранит отдельную пару
   * ссылок `next` и `prev`. Поэтому у самого ребра и у обоих его соседей
   * ссылки читаются через `disk(v)`. Кольцо второй вершины сохраняется.
   *
   * Предусловие: `e` входит в кольцо вершины `v`, и связи кольца корректны.
   *
   * @param v - Вершина, вокруг которой меняется кольцо.
   * @param e - Ребро, которое нужно отсоединить от этого кольца.
   */
  private _removeDiskEdge(v: BMVert, e: BMEdge): void {
    const d = e.disk(v);

    if (d.next === e) {
      // В кольце из одного ребра следующий элемент — оно само
      // После отсоединения у вершины больше нет точки входа в кольцо
      v.edge = null;
    } else {
      // Соседи обходят ребро (e) в обоих направлениях
      d.prev.disk(v).next = d.next;
      d.next.disk(v).prev = d.prev;

      // Если обход от вершины начинался с ребра (e), переносим вход на его соседа
      if (v.edge === e) v.edge = d.next;
    }

    // Замыкаем обе ссылки отсоединённого ребра на него самого,
    // чтобы через них больше нельзя было попасть в прежнее кольцо.
    d.next = d.prev = e;
  }

  /**
   * Отсоединяет угол `l` от кольца использований его ребра гранями (radial cycle).
   *
   * Каждый `BMLoop` в этом кольце описывает одно использование ребра `l.edge`в контуре грани.
   * Метод меняет только `radialNext`, `radialPrev` и,
   * при необходимости, точку входа `e.loop`. Связи `next` и `prev`,
   * по которым обходится контур самой грани, сохраняются.
   *
   * Предусловие: `l` входит в радиальное кольцо своего ребра,
   * и связи кольца корректны.
   *
   * @param l - Угол грани, который нужно отсоединить от радиального кольца.
   */
  private _removeRadialLoop(l: BMLoop): void {
    const e = l.edge;

    if (l.radialNext === l) {
      // Это было единственное использование ребра в радиальном кольце
      // Само ребро остаётся в топологии, но его радиальное кольцо теперь пусто
      e.loop = null;
    } else {
      // Соединяем предыдущее и следующее использования ребра напрямую
      l.radialPrev.radialNext = l.radialNext;
      l.radialNext.radialPrev = l.radialPrev;

      // Обход от ребра должен начинаться с угла, который остался в кольце
      if (e.loop === l) e.loop = l.radialNext;
    }

    // Убираем ссылки отсоединённого угла на прежних радиальных соседей
    l.radialNext = l.radialPrev = l;
  }

  /** Выбрасывает ошибку при нарушении проверяемого условия */
  private _assert(condition: boolean, message: string): void {
    if (!condition) throw new Error(`Invalid BMesh: ${message}`);
  }
}
