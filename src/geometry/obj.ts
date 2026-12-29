// Three
import { Box3, Mesh, Vector3, type Object3D } from 'three';

import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';

// Core
import { BMesh, type BMVert } from './bmesh';
import { EditableMesh } from './editable-mesh';

// Types
import type { BMPosition, BMUV } from '@/types/bmesh';

/**
 * Создаёт редактируемые полигональные меши
 * из текстового представления Wavefront OBJ.
 *
 * @remarks
 * Контуры граней читаются непосредственно из записей `f`
 * до выполнения графической триангуляции.
 *
 * Поддерживаются следующие разновидности записей:
 *
 * - `v` — геометрические координаты
 * - `vt` — текстурные координаты
 * - `vn` — проверка ссылок на нормали
 * - `f` — полигональные грани
 * - `o` и `g` — разделение геометрии на отдельные объекты
 * - `usemtl` — назначение именованных слотов материалов
 *
 * Поддерживается положительная и отрицательная индексация.
 *
 * Вершины с разными исходными индексами сохраняются
 * как отдельные элементы даже при совпадении координат.
 *
 * Начало локальной системы каждого объекта переносится
 * в центр его ограничивающего параллелепипеда.
 * Исходное пространственное расположение сохраняется
 * через позицию созданного меша.
 *
 * Нормали поверхности вычисляются заново.
 * Загрузка MTL, текстур и групп сглаживания не выполняется.
 *
 * @param content - Текстовое содержимое OBJ.
 *
 * @returns Массив построенных редактируемых мешей.
 *
 * @throws {@link Error} при некорректных координатах, индексах,
 * полигональных контурах или отсутствии граней.
 *
 * @example
 * ```ts
 * const meshes = readEditableObj(content);
 *
 * for (const mesh of meshes) {
 *   mesh.topology.validate();
 *   scene.add(mesh);
 * }
 * ```
 *
 * @see {@link EditableOBJLoader}
 * @see {@link writeSceneObj}
 *
 * @public
 */
export function readEditableObj(content: string): EditableMesh[] {
  // OBJ использует глобальные коллекции координат,
  // общие для всех объектов исходного файла.
  const positions: BMPosition[] = [];
  const uvs: BMUV[] = [];

  const meshes: EditableMesh[] = [];

  // Нормали проверяются по индексам.
  // Их значения не переносятся в текущую модель BMesh.
  let normalCount = 0;

  let name = '';
  let material = '';

  let bm = new BMesh();

  // Соответствие глобальных индексов OBJ
  // локальным вершинам текущего объекта.
  const vertices = new Map<number, BMVert>();

  // Порядок имён определяет локальные индексы материалов.
  const materials: string[] = [];

  /**
   * Завершает построение текущего объекта.
   *
   * Переносит координаты в локальную систему,
   * создаёт EditableMesh и подготавливает состояние
   * для чтения следующего объекта.
   */
  function finish(): void {
    if (!bm.faces.length) return;

    const box = new Box3();

    // Вычисляем границы всех используемых вершин.
    for (const vertex of bm.vertices) {
      box.expandByPoint(new Vector3(...vertex.position));
    }

    const center = box.getCenter(new Vector3());

    // Переносим начало локальных координат
    // в центр ограничивающего параллелепипеда.
    for (const vertex of bm.vertices) {
      vertex.position = new Vector3(...vertex.position).sub(center).toArray();
    }

    const mesh = new EditableMesh(bm);

    mesh.name = name;

    // Компенсируем изменение локальных координат,
    // сохраняя исходное расположение геометрии.
    mesh.position.copy(center);

    // Имена материалов сохраняются для последующего
    // сопоставления со слотами и обратного экспорта.
    mesh.userData.objMaterials = [...materials];

    meshes.push(mesh);

    // Следующий объект получает независимую топологию.
    // Глобальные коллекции координат OBJ сохраняются.
    bm = new BMesh();

    vertices.clear();
    materials.length = 0;
  }

  /**
   * Преобразует индекс OBJ в индекс массива JavaScript.
   *
   * @remarks
   * Положительные индексы OBJ начинаются с единицы.
   * Отрицательные отсчитываются от конца текущей коллекции.
   * Индекс 0 недопустим.
   *
   * @param value - Текстовое представление индекса.
   * @param count - Текущее количество записей.
   *
   * @returns Проверенный индекс массива.
   */
  function resolve(value: string, count: number): number {
    const n = Number(value);

    const index = n < 0 ? count + n : n - 1;

    if (!/^[+-]?\d+$/.test(value) || !Number.isSafeInteger(n) || index < 0 || index >= count) {
      throw new Error('Invalid OBJ index: ' + value);
    }

    return index;
  }

  try {
    // Объединяем строки, продолженные обратной косой чертой.
    const lines = content.replace(/\\\r?\n/g, ' ').split(/\r?\n/);

    for (const line of lines) {
      // Удаляем комментарии и разделяем запись
      // на идентификатор команды и аргументы.
      const [tag, ...parts] = line.split('#', 1)[0]!.trim().split(/\s+/);

      switch (tag) {
        case 'vn': {
          if (parts.length < 3 || !parts.slice(0, 3).map(Number).every(Number.isFinite)) {
            throw new Error('Invalid OBJ normal');
          }

          normalCount++;

          break;
        }

        case 'v': {
          if (parts.length < 3 || !parts.slice(0, 3).map(Number).every(Number.isFinite)) {
            throw new Error('Invalid OBJ position');
          }

          positions.push([Number(parts[0]), Number(parts[1]), Number(parts[2])]);

          break;
        }

        case 'vt': {
          if (!parts.length || !parts.slice(0, 2).map(Number).every(Number.isFinite)) {
            throw new Error('Invalid OBJ texture coordinate');
          }

          uvs.push([Number(parts[0]), Number(parts[1] ?? 0)]);

          break;
        }

        case 'o':
        case 'g': {
          // Завершаем предыдущий объект до смены имени.
          finish();

          name = parts.join(' ');

          break;
        }

        case 'usemtl': {
          material = parts.join(' ');

          break;
        }

        case 'f': {
          const corners: BMVert[] = [];
          const faceUV: BMUV[] = [];

          for (const part of parts) {
            // Поддерживаем варианты v, v/vt, v//vn и v/vt/vn.
            const values = part.split('/');

            if (values.length > 3) {
              throw new Error('Invalid OBJ corner: ' + part);
            }

            const [v, t, n] = values;

            if (n) {
              resolve(n, normalCount);
            }

            const index = resolve(v!, positions.length);

            let vertex = vertices.get(index);

            // Повторное использование одного OBJ-индекса
            // должно ссылаться на существующую вершину BMesh.
            if (!vertex) {
              vertex = bm.addVertex(positions[index]!);

              vertices.set(index, vertex);
            }

            corners.push(vertex);

            // Отсутствующие UV получают нулевые координаты.
            faceUV.push(t ? uvs[resolve(t, uvs.length)]! : [0, 0]);
          }

          // Некоторые источники явно замыкают контур
          // повторным включением первой вершины.
          //
          // BMesh выполняет замыкание самостоятельно.
          if (corners.length > 3 && corners.at(-1) === corners[0]) {
            corners.pop();
            faceUV.pop();
          }

          if (!materials.includes(material)) {
            materials.push(material);
          }

          // Сохраняем исходную полигональную грань целиком.
          bm.addFace(corners, faceUV, materials.indexOf(material));

          break;
        }
      }
    }

    // Последний объект может завершаться концом файла.
    finish();

    if (!meshes.length) {
      throw new Error('OBJ contains no polygon faces');
    }

    return meshes;
  } catch (error) {
    // При ошибке освобождаем ресурсы объектов,
    // которые успели успешно создаться ранее.
    for (const mesh of meshes) {
      mesh.dispose();
    }

    throw error;
  }
}

/**
 * Экспортирует дерево объектов Three.js
 * в текстовое представление Wavefront OBJ.
 *
 * @remarks
 * Для экземпляров {@link EditableMesh} используются
 * исходные вершины и полигональные контуры BMesh.
 *
 * Каждая исходная грань создаёт одну запись `f`
 * независимо от количества графических треугольников.
 *
 * Для обычных экземпляров Mesh используется стандартный
 * OBJExporter из Three.js.
 *
 * Координаты экспортируются в мировом пространстве
 * с учётом преобразований родительских объектов.
 *
 * Используется глобальная нумерация вершин, UV и нормалей
 * для всех экспортируемых объектов.
 *
 * Материалы представлены именами записей `usemtl`.
 * Содержимое MTL и текстуры отдельно не формируются.
 *
 * @param scene - Корневой объект экспортируемого дерева.
 * @param include - Предикат включения конкретного Mesh
 * в результирующее содержимое OBJ.
 *
 * @returns Текстовое содержимое OBJ.
 *
 * @example Экспорт видимых мешей
 * ```ts
 * const content = writeSceneObj(
 *   scene,
 *   (mesh) => mesh.visible,
 * );
 * ```
 *
 * @see {@link EditableOBJExporter}
 * @see {@link readEditableObj}
 *
 * @public
 */
export function writeSceneObj(
  scene: Object3D,
  include: (mesh: Mesh) => boolean = () => true,
): string {
  const output: string[] = [];

  // Глобальные счётчики записей OBJ.
  let v = 0;
  let vt = 0;
  let vn = 0;

  // Обновляем мировые матрицы корневого объекта,
  // его родителей и всех дочерних объектов.
  scene.updateWorldMatrix(true, true);

  scene.traverse((object) => {
    if (!(object instanceof Mesh) || !include(object)) {
      return;
    }

    if (!(object instanceof EditableMesh)) {
      // Создаём временное представление без дочерних объектов,
      // поскольку обход всей иерархии уже выполняется отдельно.
      const plain = new Mesh(object.geometry, object.material);

      plain.name = object.name;
      plain.matrixAutoUpdate = false;
      plain.matrixWorld.copy(object.matrixWorld);

      // Стандартный OBJExporter начинает нумерацию заново.
      // Запоминаем количество ранее экспортированных записей.
      const offset = [v, vt, vn];

      const lines = new OBJExporter().parse(plain).trimEnd().split('\n');

      for (const line of lines) {
        if (line.startsWith('v ')) v++;
        if (line.startsWith('vt ')) vt++;
        if (line.startsWith('vn ')) vn++;

        if (line.startsWith('f ')) {
          // Переводим локальные индексы экспортера
          // в глобальную нумерацию результирующего файла.
          const corners = line
            .slice(2)
            .trim()
            .split(/\s+/)
            .map((corner) =>
              corner
                .split('/')
                .map((value, index) => (value ? Number(value) + offset[index]! : ''))
                .join('/'),
            );

          output.push('f ' + corners.join(' '));
        } else {
          output.push(line);
        }
      }

      return;
    }

    const mesh = object;

    // Удаляем переносы строк из имени объекта.
    output.push('o ' + mesh.name.replace(/[\r\n]/g, ' '));

    // Сопоставление экземпляров BMVert глобальным OBJ-индексам.
    const indices = new Map<BMVert, number>();

    // Мировые координаты потребуются также при расчёте нормалей.
    const world = new Map<BMVert, Vector3>();

    for (const vertex of mesh.vertices) {
      const position = new Vector3(...vertex.position).applyMatrix4(mesh.matrixWorld);

      indices.set(vertex, ++v);

      world.set(vertex, position);

      output.push('v ' + position.toArray().join(' '));
    }

    let activeMaterial = -1;

    for (const face of mesh.faces) {
      const loops = face.loops;

      // Запись usemtl требуется только при смене материала.
      if (activeMaterial !== face.materialIndex) {
        activeMaterial = face.materialIndex;

        const label = mesh.userData.objMaterials?.[activeMaterial] || 'material_' + activeMaterial;

        output.push('usemtl ' + String(label).replace(/[\r\n]/g, ' '));
      }

      const normal = new Vector3();

      const origin = world.get(loops[0]!.vert)!;

      // Суммируем ориентированные векторные произведения
      // треугольников относительно первой вершины контура.
      //
      // Координаты уже приведены к мировому пространству,
      // поэтому учитываются преобразования самого объекта.
      for (let i = 1; i + 1 < loops.length; i++) {
        const a = world.get(loops[i]!.vert)!.clone().sub(origin);

        const b = world
          .get(loops[i + 1]!.vert)!
          .clone()
          .sub(origin);

        normal.add(a.cross(b));
      }

      output.push('vn ' + normal.normalize().toArray().join(' '));

      vn++;

      const corners = loops.map((loop) => {
        // Каждый угол сохраняет собственную текстурную
        // координату независимо от общей вершины.
        output.push('vt ' + loop.uv.join(' '));

        return indices.get(loop.vert) + '/' + ++vt + '/' + vn;
      });

      // Сохраняем исходный полигональный контур.
      output.push('f ' + corners.join(' '));
    }
  });

  return output.join('\n') + '\n';
}

/**
 * Загрузчик полигональной геометрии Wavefront OBJ.
 *
 * @remarks
 * Предоставляет объектный интерфейс для разбора
 * текстового содержимого OBJ с сохранением полигонов.
 *
 * Загрузка содержимого из файловой системы или сети
 * выполняется потребителем пакета.
 *
 * @example
 * ```ts
 * const loader = new EditableOBJLoader();
 *
 * const meshes = loader.parse(content);
 * ```
 *
 * @see {@link readEditableObj}
 *
 * @public
 */
export class EditableOBJLoader {
  /**
   * Разбирает текстовое содержимое OBJ.
   *
   * @param content - Текст исходного файла.
   *
   * @returns Массив созданных редактируемых мешей.
   *
   * @throws {@link Error} при некорректном содержимом OBJ
   * или невозможности построения геометрии.
   */
  public parse(content: string): EditableMesh[] {
    return readEditableObj(content);
  }
}

/**
 * Экспортёр полигональной геометрии Wavefront OBJ.
 *
 * @remarks
 * Предоставляет объектный интерфейс для формирования
 * текстового представления дерева объектов Three.js.
 *
 * @example
 * ```ts
 * const exporter = new EditableOBJExporter();
 *
 * const content = exporter.parse(scene);
 * ```
 *
 * @see {@link writeSceneObj}
 *
 * @public
 */
export class EditableOBJExporter {
  /**
   * Формирует текстовое представление OBJ.
   *
   * @param root - Корневой объект экспортируемого дерева.
   * @param include - Предикат включения мешей в экспорт.
   *
   * @returns Содержимое OBJ.
   */
  public parse(root: Object3D, include?: (mesh: Mesh) => boolean): string {
    return writeSceneObj(root, include);
  }
}
