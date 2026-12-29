// Core
import type { BMVert } from './bm-vert';
import type { BMLoop } from './bm-loop';

// Helpers
import { collectCycle } from './collect-cycle';
import { bindLinks } from './links';

// Types
import { BMElementKind } from '@/types/bmesh';

/**
 * Полигональная грань с одним замкнутым контуром.
 *
 * @remarks
 * Контур грани представлен двусвязным кольцом
 * углов {@link BMLoop}.
 *
 * Каждый угол содержит ссылку на геометрическую вершину
 * и ребро, соединяющее её со следующей вершиной контура.
 *
 * Например, для четырёхугольника `ABCD`:
 *
 * - первый угол использует вершину A и ребро AB
 * - второй угол использует вершину B и ребро BC
 * - третий угол использует вершину C и ребро CD
 * - четвёртый угол использует вершину D и ребро DA
 *
 * Последовательность переходов {@link BMLoop.next|next}
 * определяет направление обхода и ориентацию грани.
 *
 * Грань использует общие экземпляры {@link BMVert}
 * и не хранит отдельные копии геометрических координат.
 *
 * Текущая реализация поддерживает один внешний контур
 * без внутренних отверстий.
 *
 * @example Создание четырёхугольной грани
 * ```ts
 * const mesh = new BMesh();
 *
 * const a = mesh.addVertex([0, 0, 0]);
 * const b = mesh.addVertex([1, 0, 0]);
 * const c = mesh.addVertex([1, 1, 0]);
 * const d = mesh.addVertex([0, 1, 0]);
 *
 * const face = mesh.addFace([a, b, c, d]);
 *
 * console.log(face.vertices.length);
 * ```
 *
 * @see {@link BMesh.addFace} — создание грани.
 * @see {@link BMesh.removeFace} — удаление грани.
 * @see {@link BMLoop} — угол контура.
 * @see {@link BMEdge.faces} — смежные грани ребра.
 *
 * @public
 */
export class BMFace {
  /**
   * Признак грани при различении элементов {@link BMElement}.
   *
   * @see {@link BMElementKind.Face}
   */
  public readonly kind: BMElementKind.Face = BMElementKind.Face;

  /**
   * Устойчивый идентификатор грани внутри {@link BMesh}.
   *
   * @see {@link BMesh.getFace}
   */
  public readonly id: number;

  /**
   * Внутреннее хранилище индекса материала.
   */
  #materialIndex!: number;

  /**
   * Индекс слота материала, назначенного грани.
   *
   * @remarks
   * Значение должно быть неотрицательным безопасным
   * целым числом.
   *
   * Топология хранит только индекс соответствующего слота.
   * Конкретный объект материала и его параметры определяются
   * потребителем геометрии.
   *
   * Существование материала с указанным индексом
   * на уровне BMesh не проверяется.
   *
   * @defaultValue `0`
   *
   * @throws {@link Error} при передаче отрицательного,
   * дробного или небезопасного целого числа.
   *
   * @example
   * ```ts
   * face.materialIndex = 2;
   * ```
   */
  public get materialIndex(): number {
    return this.#materialIndex;
  }

  public set materialIndex(value: number) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error('Invalid materialIndex.');
    }

    this.#materialIndex = value;
  }

  /**
   * Угол, с которого начинается обход контура грани.
   *
   * @remarks
   * Начальным может служить любой угол кольца.
   *
   * Переход через {@link BMLoop.next|next} позволяет
   * обойти контур в прямом направлении.
   *
   * Переход через {@link BMLoop.prev|prev} позволяет
   * обойти тот же контур в обратном направлении.
   *
   * Изменение начальной точки без перестройки связей
   * сохраняет ориентацию грани.
   *
   * Значение `null` используется до завершения построения
   * контура и после удаления грани из топологии.
   *
   * @defaultValue `null`
   *
   * @see {@link BMFace.loops}
   * @see {@link BMesh.removeFace}
   */
  declare readonly loop: BMLoop | null;

  /**
   * Создаёт экземпляр грани без подключённого контура.
   *
   * @remarks
   * Конструктор инициализирует идентификатор,
   * индекс материала и пустую точку входа в контур.
   *
   * Формирование углов, подключение рёбер и регистрация
   * грани выполняются методом {@link BMesh.addFace}.
   *
   * @param id - Идентификатор грани.
   * @param materialIndex - Индекс слота материала.
   *
   * @throws {@link Error} при некорректном индексе материала.
   */
  public constructor(id: number, materialIndex = 0) {
    this.id = id;

    // Используем сеттер для проверки индекса материала.
    this.materialIndex = materialIndex;

    // Контур будет подключён после создания всех углов.
    bindLinks<BMFace>(this, { loop: null });
  }

  /**
   * Все углы грани в порядке обхода контура.
   *
   * @remarks
   * Обход начинается с {@link BMFace.loop|loop}
   * и продолжается через {@link BMLoop.next|next}
   * до возвращения к исходному углу.
   *
   * Порядок углов определяет соседство вершин
   * и имеет геометрическое значение.
   *
   * Изменение направления обхода меняет ориентацию грани.
   *
   * Каждый вызов создаёт новый массив.
   * Время обхода составляет O(k), где `k` —
   * количество углов грани.
   *
   * @returns Массив углов в порядке обхода.
   * При отсутствии контура возвращается пустой массив.
   *
   * @throws {@link Error} при некорректном замыкании кольца.
   *
   * @example Получение рёбер контура
   * ```ts
   * const edges = face.loops.map((loop) => loop.edge);
   * ```
   *
   * @see {@link BMLoop.next}
   * @see {@link BMLoop.prev}
   */
  public get loops(): readonly BMLoop[] {
    return collectCycle(this.loop, (loop) => loop.next);
  }

  /**
   * Все вершины грани в порядке обхода контура.
   *
   * @remarks
   * Для каждого угла из {@link BMFace.loops|loops}
   * извлекается соответствующая вершина
   * {@link BMLoop.vert|vert}.
   *
   * Результат содержит ссылки на существующие экземпляры
   * геометрических вершин.
   *
   * Первая вершина повторно в конец массива не добавляется.
   * Замыкание контура определяется структурой кольца.
   *
   * @returns Новый массив вершин грани.
   *
   * @throws {@link Error} при некорректном замыкании контура.
   *
   * @example Получение координат вершин
   * ```ts
   * const positions = face.vertices.map(
   *   (vertex) => vertex.position,
   * );
   * ```
   *
   * @see {@link BMFace.loops}
   * @see {@link BMVert.position}
   */
  public get vertices(): readonly BMVert[] {
    return this.loops.map((loop) => loop.vert);
  }
}
