/**
 * Вид элемента топологии {@link BMesh}
 *
 * Используется в свойстве `kind` как дискриминатор объединения {@link BMElement}
 *
 * @public
 * @enum
 */
export enum BMElementKind {
  /**
   * Вершина {@link BMesh}
   *
   * @remarks
   * Хранит позицию в локальных координатах
   */
  Vertex = 'vertex',

  /**
   * Ребро {@link BMesh}
   *
   * @remarks
   * Соединяет две вершины
   */
  Edge = 'edge',

  /**
   * Полигональная грань {@link BMesh}
   *
   * @remarks
   * Контур грани задаётся кольцом {@link BMLoop} */
  Face = 'face',
}
