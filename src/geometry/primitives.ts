// Three
import * as THREE from 'three';

// Core
import { BMesh, type BMVert } from './bmesh';

// Types
import type { BMPosition, BMUV } from '@/types/bmesh';

/**
 * Поддерживаемые виды встроенных геометрических примитивов.
 *
 * @remarks
 * Каждый вид примитива имеет собственную схему построения
 * полигональных контуров на основании структуры
 * соответствующего генератора Three.js.
 *
 * @see {@link figureTopology}
 *
 * @public
 */
export type PrimitiveType =
  | 'Plane'
  | 'Cube'
  | 'Sphere'
  | 'UVSphere'
  | 'Icosphere'
  | 'Cylinder'
  | 'Cone'
  | 'Pyramid'
  | 'Tetrahedron'
  | 'Octahedron'
  | 'Dodecahedron'
  | 'Torus'
  | 'TorusKnot'
  | 'Circle'
  | 'Ring'
  | 'Capsule';

/**
 * Фабрики исходных геометрий встроенных примитивов.
 *
 * @remarks
 * Используются для получения пространственных координат,
 * текстурных координат и групп материалов.
 *
 * Параметры сегментации связаны с алгоритмом восстановления
 * полигональных контуров в figureTopology.
 *
 * @internal
 */
const sources = {
  Plane: () => new THREE.PlaneGeometry(1, 1, 1, 1),

  Cube: () => new THREE.BoxGeometry(1, 1, 1, 1, 1, 1),

  Sphere: () => new THREE.SphereGeometry(0.5, 32, 16),

  UVSphere: () => new THREE.SphereGeometry(0.5, 32, 16),

  Icosphere: () => new THREE.IcosahedronGeometry(0.5, 0),

  Cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 32, 1, false),

  Cone: () => new THREE.ConeGeometry(0.5, 1, 32, 1, false),

  Pyramid: () => new THREE.ConeGeometry(0.5, 1, 4, 1, false),

  Tetrahedron: () => new THREE.TetrahedronGeometry(0.5, 0),

  Octahedron: () => new THREE.OctahedronGeometry(0.5, 0),

  Dodecahedron: () => new THREE.DodecahedronGeometry(0.5, 0),

  Torus: () => new THREE.TorusGeometry(0.5, 0.2, 16, 64),

  TorusKnot: () => new THREE.TorusKnotGeometry(0.4, 0.12, 96, 16),

  Circle: () => new THREE.CircleGeometry(0.5, 32),

  Ring: () => new THREE.RingGeometry(0.25, 0.5, 32),

  Capsule: () => new THREE.CapsuleGeometry(0.3, 0.8, 8, 16),
};

/**
 * Создаёт полигональную топологию встроенного примитива.
 *
 * @remarks
 * Использует известную последовательность треугольников
 * встроенных генераторов Three.js для восстановления
 * полигональных контуров.
 *
 * Внутренние диагонали групп треугольников исключаются.
 * Совпадающие позиции на UV-швах объединяются
 * в общие геометрические вершины.
 *
 * Текстурные координаты сохраняются отдельно для углов
 * каждой построенной грани.
 *
 * Например, куб содержит восемь вершин, двенадцать рёбер
 * и шесть четырёхугольных граней.
 *
 * У цилиндра боковые поверхности представлены
 * четырёхугольниками, а каждая крышка образует
 * отдельную полигональную грань.
 *
 * Алгоритм предназначен для поддерживаемых встроенных
 * генераторов с заданными параметрами сегментации.
 *
 * @param type - Вид создаваемого примитива.
 *
 * @returns Новый независимый экземпляр BMesh.
 *
 * @throws {@link Error} при неподдерживаемом типе примитива,
 * незамкнутом или несвязном полигональном контуре.
 *
 * @example Создание цилиндра
 * ```ts
 * const topology = figureTopology('Cylinder');
 *
 * topology.validate();
 *
 * const mesh = new EditableMesh(topology);
 * ```
 *
 * @see {@link PrimitiveType}
 * @see {@link BMesh.addFace}
 * @see {@link EditableMesh}
 *
 * @public
 */
export function figureTopology(type: PrimitiveType): BMesh {
  if (!Object.hasOwn(sources, type)) {
    throw new Error('Unsupported primitive: ' + type);
  }

  const source = sources[type]();

  try {
    const bm = new BMesh();

    const pos = source.getAttribute('position');
    const uv = source.getAttribute('uv');

    const count = source.index?.count ?? pos.count;

    // Для индексированной геометрии позиция определяется
    // значением индексного буфера.
    //
    // Для неиндексированной используется номер самой записи.
    const index = (slot: number) => source.index?.getX(slot) ?? slot;

    const positions: BMPosition[] = Array.from({ length: pos.count }, (_, i) => [
      pos.getX(i),
      pos.getY(i),
      pos.getZ(i),
    ]);

    // На UV-швах генераторы могут создавать несколько
    // записей с одинаковыми геометрическими координатами.
    //
    // Округление уменьшает влияние погрешности
    // вычислений с плавающей точкой.
    //
    // Такая стратегия объединения применяется только
    // для известных размеров встроенных примитивов.
    const keys = positions.map((position) =>
      position.map((value) => Math.round(value * 1e6)).join('/'),
    );

    // Каждый пространственный ключ соответствует
    // одному экземпляру геометрической вершины.
    const vertices = new Map<string, BMVert>();

    /**
     * Восстанавливает внешний контур группы треугольников.
     *
     * @remarks
     * Внутренние диагонали встречаются в противоположных
     * направлениях у соседних треугольников.
     *
     * После исключения таких пар остаются ориентированные
     * рёбра внешней границы полигона.
     *
     * @param start - Начальная позиция в последовательности индексов.
     * @param end - Исключающая конечная позиция.
     * @param material - Индекс материала результирующей грани.
     */
    function polygon(start: number, end: number, material: number): void {
      const boundary = new Map<string, [number, number]>();

      for (let i = start; i < end; i += 3) {
        const triangle = [index(i), index(i + 1), index(i + 2)];

        // После объединения совпадающих позиций
        // некоторые треугольники могут выродиться.
        //
        // Такое возможно, например, на полюсах капсулы.
        if (new Set(triangle.map((j) => keys[j])).size < 3) {
          continue;
        }

        for (let j = 0; j < 3; j++) {
          const a = triangle[j]!;

          const b = triangle[(j + 1) % 3]!;

          // Проверяем наличие того же отрезка,
          // ориентированного в противоположную сторону.
          const reverse = keys[b] + '>' + keys[a];

          if (!boundary.delete(reverse)) {
            const direct = keys[a] + '>' + keys[b];

            boundary.set(direct, [a, b]);
          }
        }
      }

      // Строим индекс исходящих рёбер внешнего контура.
      const next = new Map([...boundary.values()].map((edge) => [keys[edge[0]]!, edge]));

      const first = next.keys().next().value;

      // Группа могла состоять только из вырожденных
      // треугольников.
      if (first === undefined) return;

      const corners: BMVert[] = [];
      const uvs: BMUV[] = [];

      let current = first;

      do {
        const edge = next.get(current);

        if (!edge) {
          throw new Error('Open primitive contour');
        }

        // Удаляем обработанное ребро, чтобы обнаружить
        // повторный переход или несвязные остатки контура.
        next.delete(current);

        let vertex = vertices.get(current);

        if (!vertex) {
          vertex = bm.addVertex(positions[edge[0]]!);

          vertices.set(current, vertex);
        }

        corners.push(vertex);

        // UV извлекаются из исходной записи текущего угла.
        // Объединение геометрических вершин не должно
        // уничтожать различия текстурных координат.
        uvs.push([uv.getX(edge[0]), uv.getY(edge[0])]);

        current = keys[edge[1]]!;
      } while (current !== first);

      // После обхода единственного замкнутого контура
      // необработанных рёбер оставаться не должно.
      if (next.size) {
        throw new Error('Disconnected primitive contour');
      }

      bm.addFace(corners, uvs, material);
    }

    // При отсутствии групп рассматриваем геометрию
    // как одну последовательность с материалом 0.
    const groups = source.groups.length
      ? source.groups
      : [
          {
            start: 0,
            count,
            materialIndex: 0,
          },
        ];

    for (const group of groups) {
      const material = group.materialIndex ?? 0;

      for (let start = group.start; start < group.start + group.count; ) {
        // По умолчанию два последовательных треугольника
        // образуют один четырёхугольник.
        let size = 6;

        switch (type) {
          case 'Sphere':
          case 'UVSphere': {
            const sphere = source as THREE.SphereGeometry;

            const cap = sphere.parameters.widthSegments * 3;

            // На полюсах сохраняются треугольники.
            // Между полюсами восстанавливаются четырёхугольники.
            size = start < cap || start >= count - cap ? 3 : 6;

            break;
          }

          case 'Circle':
            // Весь круг образует одну полигональную грань.
            size = group.count;
            break;

          case 'Cylinder':
            // Нулевая группа содержит боковую поверхность.
            // Остальные группы соответствуют крышкам.
            size = material ? group.count : 6;
            break;

          case 'Cone':
          case 'Pyramid':
            // Боковая поверхность состоит из треугольников.
            // Основание восстанавливается как единая грань.
            size = material ? group.count : 3;
            break;

          case 'Dodecahedron':
            // Одна пятиугольная грань содержит три треугольника.
            size = 9;
            break;

          case 'Icosphere':
          case 'Octahedron':
          case 'Tetrahedron':
            // Исходные грани примитивов уже треугольные.
            size = 3;
            break;
        }

        polygon(start, start + size, material);

        start += size;
      }
    }

    return bm;
  } finally {
    // Временная BufferGeometry больше не требуется
    // после переноса координат и UV в топологию.
    source.dispose();
  }
}
