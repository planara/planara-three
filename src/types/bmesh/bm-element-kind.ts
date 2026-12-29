/**
 * Вид геометрического элемента топологии {@link BMesh}.
 *
 * @remarks
 * Используется в качестве дискриминатора объединения
 * {@link BMElement}, позволяя определить конкретный тип
 * элемента без дополнительных проверок экземпляров классов.
 *
 * Каждому виду элемента соответствует собственный класс
 * с характерными для него свойствами и топологическими связями.
 *
 * @example Определение типа геометрического элемента
 * ```ts
 * function inspect(element: BMElement): void {
 *   switch (element.kind) {
 *     case BMElementKind.Vertex:
 *       console.log(element.position);
 *       break;
 *
 *     case BMElementKind.Edge:
 *       console.log(element.a, element.b);
 *       break;
 *
 *     case BMElementKind.Face:
 *       console.log(element.vertices);
 *       break;
 *   }
 * }
 * ```
 *
 * @see {@link BMElement} — объединение геометрических элементов.
 * @see {@link BMVert.kind} — признак вершины.
 * @see {@link BMEdge.kind} — признак ребра.
 * @see {@link BMFace.kind} — признак грани.
 *
 * @public
 */
export enum BMElementKind {
  /**
   * Геометрическая вершина {@link BMVert}.
   *
   * Хранит положение в пространстве и точку входа
   * в кольцо инцидентных рёбер.
   */
  Vertex = 'vertex',

  /**
   * Геометрическое ребро {@link BMEdge}.
   *
   * Соединяет две вершины и связывает использования
   * этого ребра в контурах граней.
   */
  Edge = 'edge',

  /**
   * Полигональная грань {@link BMFace}.
   *
   * Представлена замкнутым контуром углов {@link BMLoop}.
   */
  Face = 'face',
}
