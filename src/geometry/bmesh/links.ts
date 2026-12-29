// Core
import type { BMVert } from '@/geometry/bmesh/bm-vert';
import type { BMLoop } from '@/geometry/bmesh/bm-loop';
import type { BMFace } from '@/geometry/bmesh/bm-face';
import type { BMEdge } from '@/geometry/bmesh/bm-edge';

// Types
import type { BMDiskLink } from '@/types/bmesh';

/**
 * Определяет набор топологических связей конкретного объекта.
 *
 * @remarks
 * У каждого элемента топологии существует собственный набор
 * ссылок, изменяемых при выполнении операций {@link BMesh}.
 *
 * - {@link BMVert} хранит точку входа в disk cycle.
 * - {@link BMEdge} хранит точку входа в radial cycle.
 * - {@link BMFace} хранит точку входа в контур грани.
 * - {@link BMLoop} хранит связи двух независимых колец.
 * - {@link BMDiskLink} хранит соседние рёбра вокруг вершины.
 *
 * Условный тип ограничивает набор свойств, доступных
 * внутренним операциям перестройки топологии.
 *
 * @internal
 */
type LinkState<T> = T extends BMEdge | BMFace
  ? Pick<T, 'loop'>
  : T extends BMVert
    ? Pick<T, 'edge'>
    : T extends BMLoop
      ? Pick<T, 'next' | 'prev' | 'radialNext' | 'radialPrev'>
      : T extends BMDiskLink
        ? BMDiskLink
        : never;

/**
 * Формирует изменяемое представление свойств переданного типа.
 *
 * @remarks
 * Модификатор `-readonly` удаляет ограничение `readonly`
 * на уровне системы типов TypeScript.
 *
 * Само преобразование типа не изменяет дескрипторы
 * свойств объекта во время выполнения JavaScript.
 *
 * @internal
 */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Внутреннее хранилище изменяемых топологических связей.
 *
 * @remarks
 * Ключом выступает экземпляр элемента топологии,
 * значением — объект с его текущими связями.
 *
 * Хранилище отделено от публичного представления элементов.
 * Внешний код получает доступ к значениям через геттеры.
 *
 * {@link WeakMap} позволяет сборщику мусора освобождать записи,
 * когда соответствующие владельцы становятся недоступными.
 *
 * @internal
 */
const records = new WeakMap<object, object>();

/**
 * Регистрирует топологические связи объекта и устанавливает
 * доступные только для чтения публичные свойства.
 *
 * @remarks
 * Для каждого свойства из `state` создаётся геттер,
 * возвращающий актуальное значение соответствующей связи.
 *
 * Изменение внутреннего состояния автоматически отражается
 * при последующем обращении к публичному свойству.
 *
 * После регистрации экземпляр замораживается через {@link Object.freeze|Object.freeze()}.
 *
 * Замораживание защищает собственные публичные свойства объекта от замены и удаления.
 *
 * Нативные приватные поля JavaScript продолжают
 * поддерживать изменение внутреннего состояния класса.
 *
 * Метод должен вызываться после инициализации всех
 * собственных публичных полей экземпляра.
 *
 * @param owner - Владелец топологических связей.
 * @param state - Начальное состояние связей.
 *
 * @internal
 */
export function bindLinks<T extends object>(owner: T, state: LinkState<T>): void {
  // Сохраняем отдельное изменяемое состояние объекта.
  records.set(owner, state);

  // Object.keys возвращает массив строк.
  // Сужаем тип ключей до свойств соответствующего LinkState.
  const keys = Object.keys(state) as Array<keyof LinkState<T>>;

  // Геттер замыкает ссылку на внутреннее состояние.
  // При каждом чтении возвращается текущее значение связи.
  for (const key of keys)
    Object.defineProperty(owner, key, { enumerable: true, get: () => state[key] });

  // Закрываем возможность замены публичных полей,
  // удаления связей и добавления новых свойств экземпляра.
  Object.freeze(owner);
}

/**
 * Возвращает изменяемое состояние топологических связей.
 *
 * @remarks
 * Используется внутренними операциями {@link BMesh} при подключении
 * и отсоединении элементов кольцевых списков.
 *
 * Возвращаемый объект содержит исходные ссылки,
 * поэтому изменения сразу становятся доступны через публичные геттеры владельца.
 *
 * @param owner - Зарегистрированный владелец связей.
 *
 * @returns Изменяемая структура топологических связей.
 *
 * @throws {@link Error}, если объект не зарегистрирован во внутреннем хранилище.
 *
 * @internal
 */
export function links<T extends object>(owner: T): Mutable<LinkState<T>> {
  const state = records.get(owner);

  if (!state) throw new Error('Unregistered link owner.');

  return state as Mutable<LinkState<T>>;
}

/**
 * Создаёт начальное состояние disk-связей ребра.
 *
 * @remarks
 * Первоначально обе ссылки указывают на переданное ребро,
 * образуя двусвязное кольцо из одного элемента.
 *
 * Для каждого конца ребра создаётся отдельный экземпляр структуры {@link BMDiskLink}.
 *
 * @param edge - Ребро, которому принадлежат связи.
 *
 * @returns Защищённое представление disk-связей.
 *
 * @internal
 */
export function diskLink(edge: BMEdge): BMDiskLink {
  const link = { next: edge, prev: edge };

  // Внутреннее состояние должно быть отдельным объектом.
  //
  // Иначе геттеры, установленные на link, обращались бы
  // к самим себе и вызывали бесконечную рекурсию.
  bindLinks(link, { ...link });

  return link;
}
