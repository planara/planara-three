// Core
import type { BMVert, BMEdge, BMFace, BMLoop } from './index';

/**
 * Представление внутренних хранилищ BMesh,
 * необходимое для проверки согласованности топологии.
 *
 * @remarks
 * Предоставляет доступ к зарегистрированным элементам
 * и дополнительным индексам без копирования коллекций.
 *
 * Правила валидации должны использовать предоставленные
 * данные исключительно для чтения.
 *
 * @internal
 */
export interface ValidationSource {
  /** Зарегистрированные вершины по идентификаторам. */
  vertices: ReadonlyMap<number, BMVert>;

  /** Зарегистрированные рёбра по идентификаторам. */
  edges: ReadonlyMap<number, BMEdge>;

  /** Зарегистрированные грани по идентификаторам. */
  faces: ReadonlyMap<number, BMFace>;

  /** Дополнительный индекс рёбер по парам вершин. */
  edgesByVertices: ReadonlyMap<string, BMEdge>;

  /**
   * Проверяет принадлежность вершины текущей топологии.
   *
   * @param vertex - Проверяемая вершина.
   */
  requireVertex(vertex: BMVert): void;

  /**
   * Формирует независимый от порядка концов ключ ребра.
   *
   * @param a - Первый конец ребра.
   * @param b - Второй конец ребра.
   */
  getEdgeKey(a: BMVert, b: BMVert): string;
}

/**
 * Контекст одного запуска проверки топологии.
 *
 * @remarks
 * Содержит исходные хранилища и временные индексы,
 * формируемые в процессе выполнения правил.
 *
 * Ожидаемые связи восстанавливаются независимо
 * от фактических кольцевых списков.
 *
 * Такое разделение позволяет обнаруживать элементы,
 * отсутствующие в кольцах, а также посторонние ссылки.
 *
 * Контекст создаётся заново для каждого запуска проверки.
 *
 * @internal
 */
interface Context extends ValidationSource {
  /**
   * Ожидаемые рёбра каждой вершины.
   *
   * Формируются на основании концов зарегистрированных рёбер.
   */
  expectedEdges: Map<BMVert, Set<BMEdge>>;

  /**
   * Ожидаемые использования каждого ребра.
   *
   * Формируются при обходе контуров зарегистрированных граней.
   */
  expectedLoops: Map<BMEdge, Set<BMLoop>>;
}

/**
 * Правило проверки согласованности топологии.
 *
 * @remarks
 * Каждое правило отвечает за определённую группу инвариантов.
 *
 * Правило может дополнять временные структуры контекста,
 * используемые последующими этапами проверки.
 *
 * Изменение проверяемой топологии во время выполнения
 * правила не допускается.
 *
 * @internal
 */
interface IBMeshRule {
  /** Имя правила, используемое при диагностике ошибок. */
  readonly name: string;

  /**
   * Проверяет соответствующую группу инвариантов.
   *
   * @param context - Общий контекст текущего запуска.
   *
   * @throws {@link Error} при обнаружении нарушения.
   */
  validate(context: Context): void;
}

/**
 * Проверяет выполнение инварианта топологии.
 *
 * @param condition - Результат проверки.
 * @param message - Описание обнаруженного нарушения.
 *
 * @throws {@link Error}, если условие не выполняется.
 */
function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error('Invalid BMesh: ' + message);
  }
}

/**
 * Проверяет геометрические координаты вершин.
 *
 * Дополнительно создаёт пустое множество ожидаемых рёбер
 * для каждой зарегистрированной вершины, включая изолированные.
 */
const verticesRule: IBMeshRule = {
  name: 'verticesRule',

  validate({ vertices, expectedEdges }) {
    for (const vertex of vertices.values()) {
      assert(
        vertex.position.length === 3 && vertex.position.every(Number.isFinite),
        'Invalid vertex position.',
      );

      // Состав множества будет определён при обходе рёбер.
      expectedEdges.set(vertex, new Set());
    }
  },
};

/**
 * Проверяет принадлежность концов рёбер и соответствие
 * дополнительного индекса фактическим элементам.
 *
 * Восстанавливает ожидаемый состав disk cycles
 * и подготавливает множества для radial cycles.
 *
 * Требует предварительного выполнения verticesRule.
 */
const edgesRule: IBMeshRule = {
  name: 'edgesRule',

  validate({ edges, edgesByVertices, requireVertex, getEdgeKey, expectedEdges, expectedLoops }) {
    for (const edge of edges.values()) {
      // Оба конца должны быть зарегистрированы
      // в том же экземпляре BMesh.
      requireVertex(edge.a);
      requireVertex(edge.b);

      // Ребро не может соединять вершину с самой собой.
      assert(edge.a !== edge.b, 'An edge connects a vertex to itself.');

      // По паре концов должен находиться именно
      // текущий экземпляр ребра.
      assert(
        edgesByVertices.get(getEdgeKey(edge.a, edge.b)) === edge,
        'Edge lookup does not match endpoints.',
      );

      // Концы ребра независимо определяют,
      // в каких disk cycles оно должно присутствовать.
      expectedEdges.get(edge.a)!.add(edge);
      expectedEdges.get(edge.b)!.add(edge);

      // Ребро может не использоваться ни одной гранью.
      // В таком случае множество останется пустым.
      expectedLoops.set(edge, new Set());
    }

    // Дополнительный индекс не должен содержать
    // лишние или отсутствующие записи.
    assert(edgesByVertices.size === edges.size, 'Edge lookup size mismatch.');
  },
};

/**
 * Проверяет полигональные грани и их контуры.
 *
 * Проверяет минимальное количество углов, уникальность
 * вершин, допустимость индекса материала, принадлежность
 * элементов, взаимность ссылок и корректность UV.
 *
 * Восстанавливает ожидаемый состав radial cycles.
 *
 * Требует предварительного выполнения edgesRule.
 */
const facesRule: IBMeshRule = {
  name: 'facesRule',

  validate({ faces, edges, requireVertex, expectedLoops }) {
    for (const face of faces.values()) {
      const loops = face.loops;

      assert(loops.length >= 3, 'A face has fewer than three corners.');

      // Одна вершина не должна встречаться несколько раз
      // в пределах поддерживаемого простого контура.
      assert(
        new Set(loops.map((loop) => loop.vert)).size === loops.length,
        'A face repeats a vertex.',
      );

      assert(
        Number.isSafeInteger(face.materialIndex) && face.materialIndex >= 0,
        'Invalid material index.',
      );

      for (const loop of loops) {
        requireVertex(loop.vert);

        assert(edges.get(loop.edge.id) === loop.edge, 'A loop references a foreign edge.');

        assert(loop.face === face, 'A loop references the wrong face.');

        // Переход вперёд и обратно должен вернуть
        // исходный экземпляр угла.
        assert(
          loop.next.prev === loop && loop.prev.next === loop,
          'Face cycle links are not reciprocal.',
        );

        const { a, b } = loop.edge;

        const start = loop.vert;
        const end = loop.next.vert;

        // Исходящее ребро должно соединять текущую
        // вершину контура со следующей.
        //
        // Порядок концов самого ребра произволен.
        assert(
          (a === start && b === end) || (b === start && a === end),
          'A loop edge does not connect its contour vertices.',
        );

        assert(loop.uv.length === 2 && loop.uv.every(Number.isFinite), 'Invalid corner UV.');

        // Фиксируем ожидаемое использование ребра
        // независимо от его фактического radial cycle.
        expectedLoops.get(loop.edge)!.add(loop);
      }
    }
  },
};

/**
 * Проверяет состав и взаимность связей disk cycles.
 *
 * Фактическое содержимое кольца каждой вершины
 * сравнивается с рёбрами, определёнными по их концам.
 *
 * Требует предварительного выполнения edgesRule.
 */
const diskRule: IBMeshRule = {
  name: 'diskRule',

  validate({ vertices, expectedEdges }) {
    for (const vertex of vertices.values()) {
      const actual = vertex.edges;

      const expected = expectedEdges.get(vertex)!;

      // Проверяем одновременно количество элементов
      // и принадлежность каждого ребра ожидаемому множеству.
      assert(
        actual.length === expected.size && actual.every((edge) => expected.has(edge)),
        'Disk cycle does not match incident edges.',
      );

      for (const edge of actual) {
        const link = edge.disk(vertex);

        // Связи проверяются относительно одной
        // и той же исходной вершины.
        assert(
          link.next.disk(vertex).prev === edge && link.prev.disk(vertex).next === edge,
          'Disk cycle links are not reciprocal.',
        );
      }
    }
  },
};

/**
 * Проверяет состав и взаимность связей radial cycles.
 *
 * Фактическое содержимое кольца каждого ребра
 * сравнивается с углами зарегистрированных граней.
 *
 * Требует предварительного выполнения facesRule.
 */
const radialRule: IBMeshRule = {
  name: 'radialRule',

  validate({ edges, expectedLoops }) {
    for (const edge of edges.values()) {
      const actual = edge.loops;

      const expected = expectedLoops.get(edge)!;

      assert(
        actual.length === expected.size && actual.every((loop) => expected.has(loop)),
        'Radial cycle does not match face corners.',
      );

      for (const loop of actual) {
        // Все углы одного radial cycle должны
        // использовать одно и то же ребро.
        assert(loop.edge === edge, 'A radial loop references the wrong edge.');

        assert(
          loop.radialNext.radialPrev === loop && loop.radialPrev.radialNext === loop,
          'Radial cycle links are not reciprocal.',
        );
      }
    }
  },
};

/**
 * Последовательность обязательных проверок топологии.
 *
 * @remarks
 * Первые три правила формируют ожидаемое состояние связей.
 * Последние два сравнивают его с фактической структурой колец.
 *
 * Порядок выполнения определяется зависимостями правил
 * от временных данных контекста.
 */
const pipeline: readonly IBMeshRule[] = [verticesRule, edgesRule, facesRule, diskRule, radialRule];

/**
 * Выполняет последовательную проверку топологии.
 *
 * @remarks
 * Для каждого запуска создаётся независимый контекст.
 * Временные индексы освобождаются после завершения проверки.
 *
 * При первом нарушении выполнение прекращается.
 * Имя правила добавляется к сообщению об ошибке,
 * исходное исключение сохраняется в свойстве `cause`.
 *
 * @param source - Представление хранилищ проверяемого BMesh.
 *
 * @throws {@link Error} при нарушении одного из инвариантов.
 *
 * @internal
 */
export function validateTopology(source: ValidationSource): void {
  const context: Context = {
    ...source,
    expectedEdges: new Map(),
    expectedLoops: new Map(),
  };

  for (const rule of pipeline) {
    try {
      rule.validate(context);
    } catch (cause) {
      throw new Error(
        rule.name + ' — ' + (cause instanceof Error ? cause.message : String(cause)),
        { cause },
      );
    }
  }
}
