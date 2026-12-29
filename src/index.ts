/**
 * Расширения Three.js для работы с трёхмерной геометрией,
 * пространственными преобразованиями и вспомогательными
 * объектами сцены.
 *
 * @remarks
 * Пакет предоставляет средства для создания и изменения
 * полигональной топологии, построения графического представления
 * геометрии и преобразования отдельных геометрических элементов.
 *
 * Основные группы возможностей:
 *
 * - управление полигональной топологией через BMesh
 * - построение редактируемых объектов Three.js
 * - генерация геометрических примитивов
 * - пространственные преобразования групп вершин
 * - импорт и экспорт полигональной геометрии OBJ
 * - вспомогательные объекты сцены и элементы управления
 *
 * @packageDocumentation
 */

// Orbit
export * from './orbit/orbit-extension';

// Axes
export * from './axes/symmetric-axes-helper';
export * from './types/axes/gizmo-axes';
export * from './types/axes/gizmo-axes-helper-options';

// Gizmo
export * from './gizmo/camera-axes-gizmo';
export * from './types/gizmo/camera-axes-gizmo-options';

// Controls
export * from './controls/modeling-transform-controls';
export * from './types/controls/edge-info';

// Topology
export * from './types/bmesh';
export * from './geometry/bmesh';

// Geometry
export * from './geometry/geometry';
export * from './geometry/editable-mesh';
export * from './geometry/vertex-transform';
export * from './geometry/primitives';

// Import / Export
export * from './geometry/obj';
