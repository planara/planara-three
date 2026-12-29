// Three
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three';

// Core
import type { BMesh, BMFace } from './bmesh';

/**
 * Выполняет триангуляцию полигональной грани.
 *
 * @remarks
 * Преобразует исходный контур грани в последовательность
 * треугольников, сохраняя исходную топологию без изменений.
 *
 * Алгоритм состоит из нескольких этапов.
 *
 * 1. Вычисление нормали контура методом Ньюэлла.
 * 2. Выбор координатной плоскости проекции.
 * 3. Проекция пространственных координат в двумерную систему.
 * 4. Триангуляция плоского контура средствами Three.js.
 * 5. Восстановление ориентации полученных треугольников.
 *
 * Поддерживаются простые выпуклые и вогнутые полигоны
 * с одним внешним контуром.
 *
 * Для неплоской грани результат определяется выбранной
 * двумерной проекцией.
 *
 * Отдельная проверка самопересечений не выполняется.
 *
 * @param face - Триангулируемая полигональная грань.
 *
 * @returns Массив треугольников. Каждый треугольник содержит
 * три индекса углов в {@link BMFace.loops}.
 *
 * @throws {@link Error}, если невозможно определить нормаль
 * или получить полную триангуляцию контура.
 *
 * @example Получение вершин каждого треугольника
 * ```ts
 * const loops = face.loops;
 *
 * for (const triangle of triangulate(face)) {
 *   const vertices = triangle.map(
 *     (index) => loops[index]!.vert,
 *   );
 *
 *   console.log(vertices);
 * }
 * ```
 *
 * @see {@link BMFace.vertices}
 * @see {@link buildGeometry}
 *
 * @public
 */
export function triangulate(face: BMFace): number[][] {
  // Сохраняем исходную последовательность вершин.
  // Индексы результата будут соответствовать этому порядку.
  const points = face.vertices.map((vertex) => new Vector3(...vertex.position));

  const normal = new Vector3();

  // Метод Ньюэлла учитывает весь контур полигона.
  // Это позволяет вычислить нормаль даже в случае,
  // когда первые три вершины лежат на одной прямой.
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;

    normal.x += (a.y - b.y) * (a.z + b.z);
    normal.y += (a.z - b.z) * (a.x + b.x);
    normal.z += (a.x - b.x) * (a.y + b.y);
  }

  // Нулевая нормаль не позволяет определить
  // устойчивое направление проекции контура.
  if (!normal.lengthSq()) {
    throw new Error(`Грань ${face.id}: вырожденный контур`);
  }

  const n = normal.clone().normalize();

  const x = Math.abs(n.x);
  const y = Math.abs(n.y);
  const z = Math.abs(n.z);

  // Исключаем координату с наибольшей компонентой нормали.
  // Соответствующая проекция сохраняет наибольшую
  // абсолютную ориентированную площадь контура.
  const axis = x > y ? (x > z ? 0 : 2) : y > z ? 1 : 2;

  const contour = points.map((point) => {
    if (axis === 0) return new Vector2(point.y, point.z);
    if (axis === 1) return new Vector2(point.z, point.x);

    return new Vector2(point.x, point.y);
  });

  // Второй аргумент содержит внутренние отверстия.
  // Текущая модель BMFace поддерживает один внешний контур.
  const triangles = ShapeUtils.triangulateShape(contour, []);

  // Для простого полигона из N вершин ожидается N - 2
  // треугольника без добавления промежуточных вершин.
  if (triangles.length !== points.length - 2) {
    throw new Error(`Грань ${face.id}: триангуляция не удалась`);
  }

  for (const triangle of triangles) {
    const i0 = triangle[0]!;
    const i1 = triangle[1]!;
    const i2 = triangle[2]!;

    const a = points[i0]!;

    const ab = points[i1]!.clone().sub(a);
    const ac = points[i2]!.clone().sub(a);

    // Векторное произведение определяет нормаль треугольника.
    //
    // Отрицательное скалярное произведение означает,
    // что треугольник ориентирован противоположно грани.
    if (ab.cross(ac).dot(normal) < 0) {
      triangle[1] = i2;
      triangle[2] = i1;
    }
  }

  return triangles;
}

/**
 * Строит графическую геометрию поверхности на основании BMesh.
 *
 * @remarks
 * Каждая полигональная грань проходит триангуляцию
 * с сохранением соответствия исходным элементам топологии.
 *
 * Результирующая BufferGeometry содержит следующие атрибуты:
 *
 * - `position` — локальные координаты вершин
 * - `uv` — текстурные координаты углов
 * - `color` — цвета записей поверхности
 * - `normal` — вычисленные нормали треугольников
 *
 * Используется неиндексированная геометрия, поэтому одна
 * топологическая вершина может иметь несколько записей
 * в графических буферах.
 *
 * Для каждой грани создаётся группа с соответствующим
 * индексом {@link BMFace.materialIndex}.
 *
 * Полученная геометрия является снимком текущей топологии.
 * Последующие изменения BMesh требуют синхронизации.
 *
 * @param topology - Исходная полигональная топология.
 *
 * @returns Объект со следующими данными:
 *
 * - `geometry` — построенная BufferGeometry
 * - `triangleFaces` — соответствие треугольников исходным граням
 * - `vertexSlots` — позиции записей каждой вершины в буфере
 *
 * @throws {@link Error} при невозможности триангуляции грани.
 *
 * @example Получение исходной грани по индексу треугольника
 * ```ts
 * const result = buildGeometry(topology);
 *
 * const face = result.triangleFaces[0];
 *
 * result.geometry.dispose();
 * ```
 *
 * @see {@link triangulate}
 * @see {@link EditableMesh.syncGeometry}
 *
 * @public
 */
export function buildGeometry(topology: BMesh) {
  const position: number[] = [];
  const uv: number[] = [];

  // Индекс треугольника соответствует индексу записи
  // исходной грани в этом массиве.
  const triangleFaces: BMFace[] = [];

  // Одна вершина может участвовать в нескольких треугольниках.
  // Сохраняем все соответствующие позиции в буфере.
  const vertexSlots = new Map<number, number[]>();

  const geometry = new BufferGeometry();

  for (const face of topology.faces) {
    const loops = face.loops;

    // Каждая запись position содержит три компоненты.
    // Для группы материала требуется индекс вершины.
    const start = position.length / 3;

    for (const triangle of triangulate(face)) {
      triangleFaces.push(face);

      for (const index of triangle) {
        const loop = loops[index]!;

        const slot = position.length / 3;

        const slots = vertexSlots.get(loop.vert.id) ?? [];

        slots.push(slot);

        vertexSlots.set(loop.vert.id, slots);

        // Геометрическая позиция общая для всех
        // использований одной вершины.
        position.push(...loop.vert.position);

        // Текстурные координаты индивидуальны
        // для каждого угла полигональной грани.
        uv.push(...loop.uv);
      }
    }

    // Все треугольники одной грани используют
    // один индекс слота материала.
    geometry.addGroup(start, position.length / 3 - start, face.materialIndex);
  }

  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));

  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));

  // Начальное значение цвета — белое.
  // Конкретная окраска может быть назначена позднее.
  geometry.setAttribute('color', new Float32BufferAttribute(new Array(position.length).fill(1), 3));

  // Для неиндексированной геометрии нормали
  // рассчитываются отдельно для каждого треугольника.
  geometry.computeVertexNormals();

  // Обновляем пространственные границы,
  // используемые при проверке видимости и пересечений.
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    triangleFaces,
    vertexSlots,
  };
}
