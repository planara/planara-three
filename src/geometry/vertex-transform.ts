// Three
import { Matrix4, Object3D, Vector3 } from 'three';

// Core
import type { BMVert } from './bmesh';
import type { EditableMesh } from './editable-mesh';

// Types
import type { BMPosition } from '@/types/bmesh';

/**
 * Управляет совместным пространственным преобразованием
 * группы геометрических вершин.
 *
 * @remarks
 * Для управления группой используется общий объект
 * {@link VertexTransform.target}, совместимый со стандартными
 * TransformControls из Three.js.
 *
 * Поддерживаются перемещение, вращение и масштабирование
 * относительно общего центра выбранных вершин.
 *
 * Исходные координаты сохраняются в начале преобразования.
 * Последующие изменения рассчитываются относительно
 * сохранённого состояния.
 *
 * Общие вершины нескольких рёбер или граней
 * преобразуются только один раз.
 *
 * Типичный порядок использования:
 *
 * 1. Установить вершины через {@link VertexTransform.set}.
 * 2. Сохранить начальное состояние через {@link VertexTransform.begin}.
 * 3. Вызывать {@link VertexTransform.apply} при изменении target.
 * 4. Повторно установить центр через set после завершения операции.
 *
 * @example Преобразование вершин грани
 * ```ts
 * const transform = new VertexTransform();
 *
 * scene.add(transform.target);
 *
 * transform.set(mesh, face.vertices);
 * transform.begin(mesh);
 *
 * transform.target.position.y += 1;
 *
 * transform.apply(mesh);
 * ```
 *
 * @see {@link BMesh.collectVertices}
 * @see {@link EditableMesh.syncGeometry}
 *
 * @public
 */
export class VertexTransform {
  /**
   * Меш, которому принадлежат преобразуемые вершины.
   *
   * Используется для предотвращения применения сохранённых
   * координат к другому экземпляру геометрии.
   */
  private owner: EditableMesh | undefined;

  /**
   * Общий объект пространственного преобразования.
   *
   * @remarks
   * Положение объекта соответствует центру переданных вершин.
   *
   * Изменения позиции, вращения и масштаба используются
   * для формирования результирующей матрицы преобразования.
   *
   * Перед вычислением центра рекомендуется подключить объект
   * к окончательному родителю в сцене.
   *
   * @example Подключение TransformControls
   * ```ts
   * scene.add(transform.target);
   *
   * transform.set(mesh, vertices);
   *
   * controls.attach(transform.target);
   * ```
   */
  public readonly target = new Object3D();

  /**
   * Уникальные вершины текущей группы преобразования.
   */
  private vertices: readonly BMVert[] = [];

  /**
   * Локальные координаты вершин на момент вызова begin().
   *
   * Ключом является исходный экземпляр геометрической вершины.
   */
  private readonly initial = new Map<BMVert, BMPosition>();

  /**
   * Обратная мировая матрица начального состояния target.
   *
   * Позволяет переводить исходные мировые координаты вершин
   * в систему координат центра преобразования.
   */
  private readonly startWorldInverse = new Matrix4();

  /**
   * Мировая матрица меша в начале преобразования.
   *
   * Используется для получения исходных мировых координат
   * из сохранённых локальных координат вершин.
   */
  private readonly meshStartWorld = new Matrix4();

  /**
   * Очищает текущее состояние преобразования.
   *
   * @remarks
   * Удаляет ссылки на выбранные вершины, исходные координаты
   * и связанный меш.
   *
   * Уже применённые изменения геометрии сохраняются.
   * Сам объект {@link VertexTransform.target} продолжает
   * существовать.
   *
   * Для отмены активного преобразования используйте
   * {@link VertexTransform.rollback}.
   */
  public clear(): void {
    this.owner = undefined;
    this.vertices = [];

    this.initial.clear();
  }

  /**
   * Устанавливает группу вершин и вычисляет общий центр.
   *
   * @remarks
   * Повторяющиеся вершины исключаются по ссылочной идентичности.
   *
   * Центр определяется как среднее арифметическое координат
   * всех уникальных вершин.
   *
   * Полученная точка переводится из локальной системы меша
   * в мировое пространство, затем в систему родителя target.
   *
   * Вращение target сбрасывается, масштаб устанавливается
   * в единичное значение.
   *
   * Вызов метода очищает ранее сохранённое начальное состояние.
   *
   * @param mesh - Меш, содержащий преобразуемые вершины.
   * @param vertices - Исходная коллекция вершин.
   *
   * @throws {@link Error}, если вершина принадлежит другой топологии.
   *
   * @see {@link VertexTransform.begin}
   */
  public set(mesh: EditableMesh, vertices: readonly BMVert[]): void {
    // Предыдущий снимок больше не соответствует новой группе.
    this.initial.clear();

    // Проверяем принадлежность вершин и исключаем повторения.
    this.vertices = mesh.topology.collectVertices(vertices);

    this.owner = mesh;

    const center = new Vector3();

    // Суммируем локальные координаты уникальных вершин.
    for (const vertex of this.vertices) {
      center.add(new Vector3(...vertex.position));
    }

    // Для пустой группы сохраняем локальное начало координат.
    if (this.vertices.length) {
      center.divideScalar(this.vertices.length);
    }

    // Учитываем преобразования самого меша и его родителей.
    mesh.updateWorldMatrix(true, false);

    center.applyMatrix4(mesh.matrixWorld);

    // position объекта задаётся относительно его родителя.
    this.target.parent?.worldToLocal(center);

    this.target.position.copy(center);

    // Новая операция начинается без дополнительного
    // вращения и масштабирования относительно target.
    this.target.quaternion.identity();

    this.target.scale.set(1, 1, 1);

    this.target.updateWorldMatrix(true, false);
  }

  /**
   * Сохраняет начальное состояние преобразования.
   *
   * @remarks
   * Создаёт снимок локальных координат всех вершин,
   * мировой матрицы меша и обратной мировой матрицы target.
   *
   * Метод необходимо вызвать до первого изменения target
   * в рамках новой операции.
   *
   * До завершения операции состав преобразуемой топологии
   * должен оставаться согласованным с сохранёнными вершинами.
   *
   * @param mesh - Меш текущей группы преобразования.
   *
   * @throws {@link Error}, если группа пуста, передан другой меш
   * или одна из начальных матриц необратима.
   *
   * @see {@link VertexTransform.apply}
   * @see {@link VertexTransform.rollback}
   */
  public begin(mesh: EditableMesh): void {
    if (mesh !== this.owner || !this.vertices.length) {
      throw new Error('Call set() with vertices from this mesh first.');
    }

    this.initial.clear();

    // Сохраняем независимые копии исходных координат.
    for (const vertex of this.vertices) {
      this.initial.set(vertex, [...vertex.position]);
    }

    this.target.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);

    // Матрица с нулевым определителем необратима.
    // Такое состояние возможно при нулевом масштабе
    // объекта или одного из его родителей.
    if (!mesh.matrixWorld.determinant() || !this.target.matrixWorld.determinant()) {
      this.initial.clear();

      throw new Error('Non-invertible matrix.');
    }

    // Обратная матрица начального target используется
    // на протяжении всей текущей операции.
    this.startWorldInverse.copy(this.target.matrixWorld).invert();

    this.meshStartWorld.copy(mesh.matrixWorld);
  }

  /**
   * Применяет текущее пространственное преобразование
   * к сохранённым координатам вершин.
   *
   * @remarks
   * Результирующее преобразование рассчитывается
   * относительно состояния, сохранённого методом
   * {@link VertexTransform.begin}.
   *
   * Для каждой вершины выполняются следующие переходы.
   *
   * 1. Из исходной локальной системы меша в мировую.
   * 2. Из мировой системы в начальную систему target.
   * 3. Из системы target в текущее мировое пространство.
   * 4. Из мирового пространства в текущую локальную систему меша.
   *
   * Повторный вызов при неизменном target не накапливает
   * ранее применённое преобразование.
   *
   * После обновления координат выполняется синхронизация
   * графического представления меша.
   *
   * При ошибке обновления координат или триангуляции
   * сохранённые координаты предыдущего состояния
   * восстанавливаются.
   *
   * @param mesh - Меш текущей группы преобразования.
   *
   * @throws {@link Error}, если преобразование не инициализировано,
   * передан другой меш, матрица некорректна или невозможно
   * построить результирующую геометрию.
   *
   * @see {@link EditableMesh.syncGeometry}
   * @see {@link VertexTransform.rollback}
   */
  public apply(mesh: EditableMesh): void {
    if (mesh !== this.owner || !this.initial.size) {
      throw new Error('Call begin() on this mesh first.');
    }

    this.target.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);

    if (mesh.matrixWorld.determinant() === 0 || this.startWorldInverse.determinant() === 0) {
      throw new Error('Преобразование невозможно при нулевом масштабе родителя.');
    }

    // Итоговая матрица преобразует исходные локальные
    // координаты вершины в новые локальные координаты.
    //
    // P' = inverse(M) × T × inverse(T0) × M0 × P
    //
    // P  — исходная локальная позиция вершины.
    // M0 — мировая матрица меша в начале операции.
    // T0 — мировая матрица target в начале операции.
    // T  — текущая мировая матрица target.
    // M  — текущая мировая матрица меша.
    //
    // При умножении на вектор преобразования
    // применяются справа налево.
    const delta = mesh.matrixWorld
      .clone()
      .invert()
      .multiply(this.target.matrixWorld)
      .multiply(this.startWorldInverse)
      .multiply(this.meshStartWorld);

    if (!delta.elements.every(Number.isFinite)) {
      throw new Error('Некорректная матрица преобразования.');
    }

    // initial содержит состояние начала всей операции.
    // previous содержит состояние перед текущим применением.
    //
    // Такое разделение позволяет восстановить последний
    // корректный результат при ошибке очередного изменения.
    const previous = new Map<BMVert, BMPosition>();

    try {
      for (const [vertex, position] of this.initial) {
        // Каждый раз используем исходную позицию,
        // исключая накопление преобразований между вызовами.
        const next = new Vector3(...position).applyMatrix4(delta).toArray();

        if (!next.every(Number.isFinite)) {
          throw new Error('Некорректные координаты вершины.');
        }

        previous.set(vertex, [...vertex.position]);

        vertex.position = next;
      }

      // Перестраиваем поверхность только после обновления
      // всех вершин текущей группы.
      mesh.syncGeometry();
    } catch (error) {
      // Восстанавливаем координаты, которые успели измениться.
      for (const [vertex, position] of previous) {
        vertex.position = position;
      }

      throw error;
    }
  }

  /**
   * Отменяет изменения текущего преобразования.
   *
   * @remarks
   * Восстанавливает координаты, сохранённые при последнем
   * вызове {@link VertexTransform.begin}.
   *
   * После восстановления перестраивает графическую геометрию
   * и повторно вычисляет центр группы вершин.
   *
   * Сохранённое начальное состояние очищается.
   * Для следующей операции требуется повторный вызов begin().
   *
   * @param mesh - Меш текущей группы преобразования.
   *
   * @throws {@link Error}, если активное преобразование отсутствует
   * или передан другой экземпляр меша.
   */
  public rollback(mesh: EditableMesh): void {
    if (mesh !== this.owner || !this.initial.size) {
      throw new Error('No active transform.');
    }

    // Возвращаем все вершины в состояние начала операции.
    for (const [vertex, position] of this.initial) {
      vertex.position = position;
    }

    mesh.syncGeometry();

    // Пересчитываем положение общего центра после отката.
    this.set(mesh, this.vertices);
  }
}
