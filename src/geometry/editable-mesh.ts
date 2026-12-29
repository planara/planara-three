// Three
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  type Intersection,
  type ColorRepresentation,
} from 'three';

// Core
import type { BMesh, BMEdge, BMFace, BMVert } from './bmesh';

// Helpers
import { buildGeometry } from './geometry';

// Types
import type { BMElement } from '@/types/bmesh';

/**
 * Параметры графического представления {@link EditableMesh}.
 *
 * @remarks
 * Позволяют настроить материал поверхности, размеры точек
 * и цвета отдельных состояний геометрических элементов.
 *
 * @public
 */
export interface EditableMeshOptions {
  /**
   * Исходный материал поверхности.
   *
   * Переданный экземпляр клонируется при создании меша.
   * Ссылки на используемые текстуры могут оставаться общими.
   *
   * При отсутствии значения создаётся MeshStandardMaterial.
   */
  material?: MeshStandardMaterial;

  /**
   * Размер отображаемой вершины.
   *
   * Используется материалом PointsMaterial
   * с отключённым уменьшением размера по расстоянию.
   *
   * @defaultValue `8`
   */
  vertexSize?: number;

  /**
   * Базовый цвет топологических рёбер.
   *
   * @defaultValue `'#172531'`
   */
  edgeColor?: ColorRepresentation;

  /**
   * Базовый цвет поверхности.
   *
   * @defaultValue `'#638faa'`
   */
  faceColor?: ColorRepresentation;

  /**
   * Базовый цвет геометрических вершин.
   *
   * @defaultValue `'#b8cddc'`
   */
  vertexColor?: ColorRepresentation;

  /**
   * Цвет выделенных элементов.
   *
   * @defaultValue `'#ffb454'`
   */
  selectedColor?: ColorRepresentation;

  /**
   * Цвет элемента при наведении.
   *
   * @defaultValue `'#84f3d3'`
   */
  hoveredColor?: ColorRepresentation;
}

/**
 * Графическое представление полигональной топологии
 * {@link BMesh} в сцене Three.js.
 *
 * @remarks
 * Объединяет три представления одной геометрической модели.
 *
 * 1. Поверхность из триангулированных полигональных граней.
 * 2. Топологические рёбра через {@link EditableMesh.edgeView}.
 * 3. Геометрические вершины через {@link EditableMesh.vertexView}.
 *
 * Исходная полигональная структура сохраняется независимо
 * от количества треугольников графической поверхности.
 *
 * Изменение положения, вращения или масштаба самого объекта
 * не изменяет локальные координаты вершин BMesh.
 *
 * После ручного изменения топологии необходимо вызвать
 * {@link EditableMesh.syncGeometry}.
 *
 * @example Создание редактируемого примитива
 * ```ts
 * const topology = figureTopology('Cube');
 *
 * const mesh = new EditableMesh(topology, {
 *   faceColor: '#638faa',
 *   edgeColor: '#172531',
 *   vertexSize: 8,
 * });
 *
 * scene.add(mesh);
 * ```
 *
 * @example Изменение положения вершины
 * ```ts
 * const vertex = mesh.vertices[0]!;
 *
 * vertex.position = [1, 2, 3];
 *
 * mesh.syncGeometry();
 * ```
 *
 * @see {@link BMesh}
 * @see {@link EditableMeshOptions}
 * @see {@link buildGeometry}
 * @see {@link VertexTransform}
 *
 * @public
 */
export class EditableMesh extends Mesh<BufferGeometry, MeshStandardMaterial> {
  /**
   * Графическое представление топологических рёбер.
   *
   * @remarks
   * Каждое ребро представлено независимым отрезком
   * между координатами его концевых вершин.
   *
   * Диагонали, возникшие при триангуляции поверхности,
   * в эту геометрию не включаются.
   *
   * @see {@link EditableMesh.renderedEdges}
   * @see {@link EditableMesh.setEdgesVisible}
   */
  public readonly edgeView = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({
      vertexColors: true,
    }),
  );

  /**
   * Графическое представление геометрических вершин.
   *
   * @remarks
   * Каждая зарегистрированная вершина BMesh представлена
   * одной точкой, включая изолированные вершины.
   *
   * @see {@link EditableMesh.renderedVertices}
   * @see {@link EditableMesh.setVerticesVisible}
   */
  public readonly vertexView = new Points(
    new BufferGeometry(),
    new PointsMaterial({
      size: 8,
      sizeAttenuation: false,
      vertexColors: true,
    }),
  );

  /** Исходные грани в порядке треугольников поверхности. */
  #triangles: readonly BMFace[] = [];

  /** Рёбра в порядке отрезков текущего графического буфера. */
  #renderedEdges: readonly BMEdge[] = [];

  /** Вершины в порядке точек текущего графического буфера. */
  #renderedVertices: readonly BMVert[] = [];

  /**
   * Соответствие треугольников графической поверхности
   * исходным полигональным граням.
   *
   * @remarks
   * Индекс элемента массива соответствует `faceIndex`,
   * возвращаемому Three.js Raycaster.
   *
   * Одна полигональная грань может присутствовать
   * в массиве несколько раз.
   *
   * Например, четырёхугольная грань обычно представлена
   * двумя треугольниками с общей ссылкой на BMFace.
   *
   * @see {@link EditableMesh.getFaceByTriangle}
   */
  public get triangleFaces(): readonly BMFace[] {
    return this.#triangles;
  }

  /**
   * Топологические рёбра в порядке текущего LineSegments.
   *
   * @remarks
   * Индекс элемента соответствует номеру отрезка.
   * Один отрезок занимает две позиции в буфере координат.
   *
   * @see {@link EditableMesh.getEdgeByHitIndex}
   */
  public get renderedEdges(): readonly BMEdge[] {
    return this.#renderedEdges;
  }

  /**
   * Геометрические вершины в порядке текущего Points.
   *
   * Индекс элемента соответствует индексу точки
   * в графическом буфере.
   *
   * @see {@link EditableMesh.getVertexByHitIndex}
   */
  public get renderedVertices(): readonly BMVert[] {
    return this.#renderedVertices;
  }

  /**
   * Соответствие идентификаторов вершин позициям
   * в буфере координат поверхности.
   *
   * @remarks
   * Неиндексированная геометрия содержит отдельную запись
   * для каждого угла графического треугольника.
   *
   * Одна геометрическая вершина может иметь несколько
   * соответствующих записей в атрибуте `position`.
   *
   * Изолированные вершины и вершины свободных рёбер,
   * не участвующие в гранях, могут отсутствовать в таблице.
   *
   * Таблица заменяется при синхронизации геометрии.
   */
  public vertexSlots = new Map<number, number[]>();

  /** Элементы, для которых применяется цвет выделения. */
  private selected: ReadonlySet<BMElement> = new Set();

  /** Элемент, для которого применяется цвет наведения. */
  private hovered: BMElement | null = null;

  /**
   * Создаёт графическое представление переданной топологии.
   *
   * @remarks
   * Исходный экземпляр BMesh сохраняется по ссылке.
   *
   * Конструктор создаёт материалы и геометрии поверхности,
   * рёбер и вершин, после чего выполняет первоначальную
   * синхронизацию с состоянием топологии.
   *
   * @param topology - Исходная полигональная топология.
   * @param options - Настройки отображения геометрии.
   *
   * @throws {@link Error} при невозможности построить поверхность.
   */
  public constructor(
    public readonly topology: BMesh,
    private readonly options: EditableMeshOptions = {},
  ) {
    super(
      new BufferGeometry(),

      options.material?.clone() ??
        new MeshStandardMaterial({
          vertexColors: true,
          side: DoubleSide,
          roughness: 0.78,

          // Смещение глубины поверхности уменьшает
          // мерцание совпадающих с ней отрезков.
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
    );

    // Подсветка элементов реализована через атрибут color.
    this.material.vertexColors = true;

    this.vertexView.material.size = options.vertexSize ?? 8;

    // Дочерние объекты наследуют пространственное
    // преобразование основной поверхности.
    this.add(this.edgeView, this.vertexView);

    this.syncGeometry();
  }

  /**
   * Вершины исходной топологии.
   *
   * @see {@link BMesh.vertices}
   */
  public get vertices(): readonly BMVert[] {
    return this.topology.vertices;
  }

  /**
   * Рёбра исходной топологии.
   *
   * @see {@link BMesh.edges}
   */
  public get edges(): readonly BMEdge[] {
    return this.topology.edges;
  }

  /**
   * Полигональные грани исходной топологии.
   *
   * @see {@link BMesh.faces}
   */
  public get faces(): readonly BMFace[] {
    return this.topology.faces;
  }

  /**
   * Синхронизирует графические буферы с текущей топологией.
   *
   * @remarks
   * Полностью перестраивает геометрию поверхности,
   * топологических рёбер и геометрических вершин.
   *
   * Обновляет таблицы соответствия, используемые
   * для определения элементов топологии при пересечении луча.
   *
   * После перестройки восстанавливает текущую подсветку.
   *
   * Метод требуется после изменения координат вершин,
   * текстурных координат, индексов материалов или состава
   * геометрических элементов.
   *
   * Полное построение буферов требует дополнительной памяти.
   * При последовательности ручных изменений рекомендуется
   * выполнять синхронизацию после завершения всей операции.
   *
   * @throws {@link Error} при невозможности триангуляции поверхности.
   *
   * @see {@link buildGeometry}
   * @see {@link EditableMesh.highlight}
   */
  public syncGeometry(): void {
    // Сначала полностью строим новую поверхность.
    // При ошибке триангуляции старая геометрия сохраняется.
    const built = buildGeometry(this.topology);

    // Освобождаем графические ресурсы предыдущей поверхности.
    this.geometry.dispose();

    this.geometry = built.geometry;

    // Сохраняем соответствие треугольников исходным граням.
    this.#triangles = Object.freeze(built.triangleFaces);

    this.vertexSlots = built.vertexSlots;

    // Снимки определяют порядок элементов
    // в соответствующих графических буферах.
    this.#renderedEdges = Object.freeze(this.edges);

    this.#renderedVertices = Object.freeze(this.vertices);

    // На каждое ребро приходится две позиции.
    this.replaceView(
      this.edgeView,
      this.renderedEdges.flatMap((edge) => [...edge.a.position, ...edge.b.position]),
    );

    // На каждую геометрическую вершину приходится одна позиция.
    this.replaceView(
      this.vertexView,
      this.renderedVertices.flatMap((vertex) => vertex.position),
    );

    // Новые буферы цветов необходимо заполнить повторно.
    this.highlight(this.selected, this.hovered);
  }

  /**
   * Переключает отображение топологического каркаса.
   *
   * @remarks
   * При включении скрывает материал поверхности
   * и включает отображение топологических рёбер.
   *
   * Видимость точек управляется независимо.
   * При отключении каркаса поверхность снова отображается.
   *
   * Режим не изменяет состав исходной топологии.
   *
   * @param enabled - Необходимость отображения каркаса.
   *
   * @see {@link EditableMesh.setEdgesVisible}
   * @see {@link EditableMesh.setXRay}
   */
  public setWireframe(enabled: boolean): void {
    this.material.visible = !enabled;

    if (enabled) {
      this.setEdgesVisible(true);
    }
  }

  /**
   * Управляет видимостью топологических рёбер.
   *
   * @param visible - Состояние видимости LineSegments.
   */
  public setEdgesVisible(visible: boolean): void {
    this.edgeView.visible = visible;
  }

  /**
   * Управляет видимостью геометрических вершин.
   *
   * @param visible - Состояние видимости Points.
   */
  public setVerticesVisible(visible: boolean): void {
    this.vertexView.visible = visible;
  }

  /**
   * Управляет отображением скрытых рёбер и вершин.
   *
   * @remarks
   * При включении отключает проверку и запись глубины
   * для материалов LineSegments и Points.
   *
   * Точки и отрезки становятся видимыми сквозь поверхность.
   * Порядок отрисовки устанавливается таким образом,
   * чтобы точки отображались поверх рёбер.
   *
   * Метод изменяет только графическое представление.
   * Фильтрация результатов Raycaster выполняется отдельно.
   *
   * @param enabled - Состояние режима X-Ray.
   */
  public setXRay(enabled: boolean): void {
    for (const view of [this.edgeView, this.vertexView]) {
      view.material.depthTest = !enabled;
      view.material.depthWrite = !enabled;

      view.renderOrder = enabled ? (view === this.edgeView ? 1 : 2) : 0;
    }
  }

  /**
   * Возвращает исходную грань по индексу треугольника.
   *
   * @param index - Индекс треугольника поверхности.
   *
   * @returns Соответствующая полигональная грань
   * либо `undefined` при отсутствии записи.
   */
  public getFaceByTriangle(index: number): BMFace | undefined {
    return this.triangleFaces[index];
  }

  /**
   * Возвращает топологическое ребро по индексу попадания
   * в геометрию LineSegments.
   *
   * @remarks
   * Результат пересечения содержит индекс начальной точки
   * отрезка в буфере координат.
   *
   * Поскольку каждый отрезок занимает две последовательные
   * позиции, номер ребра определяется делением индекса на два.
   *
   * @param index - Индекс точки из результата Raycaster.
   *
   * @returns Соответствующее ребро либо `undefined`.
   */
  public getEdgeByHitIndex(index: number): BMEdge | undefined {
    return this.renderedEdges[Math.floor(index / 2)];
  }

  /**
   * Возвращает геометрическую вершину по индексу точки.
   *
   * @param index - Индекс точки из результата Raycaster.
   *
   * @returns Соответствующая вершина либо `undefined`.
   */
  public getVertexByHitIndex(index: number): BMVert | undefined {
    return this.renderedVertices[index];
  }

  /**
   * Сопоставляет результат пересечения луча
   * с элементом исходной топологии.
   *
   * @remarks
   * Способ определения элемента зависит от объекта,
   * с которым произошло пересечение.
   *
   * - Поверхность использует `faceIndex`.
   * - LineSegments использует индекс начала отрезка.
   * - Points использует индекс точки.
   *
   * Результат должен относиться к текущей версии
   * графических буферов данного экземпляра.
   *
   * @param hit - Результат пересечения Three.js Raycaster.
   *
   * @returns Элемент топологии либо `undefined`,
   * если объект не принадлежит текущему мешу
   * или соответствующий индекс отсутствует.
   *
   * @example
   * ```ts
   * const hits = raycaster.intersectObject(mesh, true);
   *
   * for (const hit of hits) {
   *   const element = mesh.resolveHit(hit);
   *
   *   if (element) {
   *     console.log(element.kind, element.id);
   *   }
   * }
   * ```
   */
  public resolveHit(hit: Intersection): BMElement | undefined {
    if (hit.object === this && hit.faceIndex != null) {
      return this.getFaceByTriangle(hit.faceIndex);
    }

    if (hit.index === undefined) {
      return undefined;
    }

    if (hit.object === this.edgeView) {
      return this.getEdgeByHitIndex(hit.index);
    }

    if (hit.object === this.vertexView) {
      return this.getVertexByHitIndex(hit.index);
    }

    return undefined;
  }

  /**
   * Обновляет цвета геометрических элементов.
   *
   * @remarks
   * Цвет определяется состоянием каждого элемента
   * с учётом следующего приоритета.
   *
   * 1. Выделенный элемент.
   * 2. Элемент под указателем.
   * 3. Базовый цвет соответствующего представления.
   *
   * Для полигональной грани окрашиваются все треугольники,
   * полученные при её триангуляции.
   *
   * Текущее состояние сохраняется для последующего
   * восстановления при синхронизации геометрии.
   *
   * @param selected - Множество выделенных элементов.
   * @param hovered - Элемент под указателем либо `null`.
   *
   * @example Сброс подсветки
   * ```ts
   * mesh.highlight(new Set(), null);
   * ```
   */
  public highlight(selected: ReadonlySet<BMElement>, hovered: BMElement | null): void {
    this.selected = new Set(selected);
    this.hovered = hovered;

    // stride определяет количество записей цвета,
    // используемых одним элементом представления.
    const setColor = (
      geometry: BufferGeometry,
      items: readonly BMElement[],
      stride: number,
      base: ColorRepresentation,
    ): void => {
      const colors = geometry.getAttribute('color');

      items.forEach((element, index) => {
        const color = new Color(
          selected.has(element)
            ? (this.options.selectedColor ?? '#ffb454')
            : element === hovered
              ? (this.options.hoveredColor ?? '#84f3d3')
              : base,
        );

        // Изменяем все записи текущего элемента.
        for (let j = 0; j < stride; j++) {
          colors.setXYZ(index * stride + j, color.r, color.g, color.b);
        }
      });

      // Уведомляем Three.js о необходимости
      // повторной загрузки атрибута на GPU.
      colors.needsUpdate = true;
    };

    // Три записи цвета на треугольник.
    setColor(this.geometry, this.triangleFaces, 3, this.options.faceColor ?? '#638faa');

    // Две записи цвета на отрезок.
    setColor(this.edgeView.geometry, this.renderedEdges, 2, this.options.edgeColor ?? '#172531');

    // Одна запись цвета на точку.
    setColor(
      this.vertexView.geometry,
      this.renderedVertices,
      1,
      this.options.vertexColor ?? '#b8cddc',
    );
  }

  /**
   * Освобождает графические ресурсы текущего экземпляра.
   *
   * @remarks
   * Освобождаются геометрии и материалы поверхности,
   * рёбер и вершин.
   *
   * Исходная топология BMesh сохраняется.
   * Текстуры материалов автоматически не освобождаются,
   * поскольку могут использоваться другими объектами.
   *
   * Удаление объекта из родительской сцены выполняется
   * отдельно владельцем объекта.
   *
   * @example
   * ```ts
   * mesh.removeFromParent();
   * mesh.dispose();
   * ```
   */
  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();

    this.edgeView.geometry.dispose();
    this.edgeView.material.dispose();

    this.vertexView.geometry.dispose();
    this.vertexView.material.dispose();
  }

  /**
   * Перестраивает геометрию вспомогательного представления.
   *
   * @remarks
   * Создаёт новые буферы координат и цветов,
   * пересчитывает ограничивающую сферу и освобождает
   * ресурсы предыдущей геометрии.
   *
   * @param view - Представление рёбер или вершин.
   * @param positions - Последовательность координат XYZ.
   */
  private replaceView(view: LineSegments | Points, positions: number[]): void {
    const geometry = new BufferGeometry();

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));

    geometry.setAttribute(
      'color',
      new Float32BufferAttribute(new Array(positions.length).fill(1), 3),
    );

    geometry.computeBoundingSphere();

    view.geometry.dispose();

    view.geometry = geometry;
  }
}
