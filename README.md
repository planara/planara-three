![build](https://github.com/planara/planara-three/actions/workflows/build.yml/badge.svg)
![deploy](https://github.com/planara/planara-three/actions/workflows/deploy.yml/badge.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](http://makeapullrequest.com)

[![npm downloads](https://img.shields.io/npm/dm/@planara/three.svg)](https://www.npmjs.com/package/@planara/three)
[![npm total downloads](https://img.shields.io/npm/dt/@planara/three.svg)](https://www.npmjs.com/package/@planara/three)

## Planara Three

Набор расширений и вспомогательных классов для работы с Three.js в проектах Planara.

Пакет содержит дополнительные элементы, которые используются ядром редактора: расширенные контролы, вспомогательные объекты сцены, гизмо осей и другие утилиты поверх Three.js.

## Установка

Пакет ожидает, что `three` и `@types/three` уже установлены в проекте как peer dependencies.

```bash
npm install @planara/three three @types/three
```

или

```bash
yarn add @planara/three three @types/three
```
Если `three` уже установлен в проекте, достаточно установить только пакет расширений:

```bash
npm install @planara/three
```

## Возможности

Пакет предоставляет:

- расширенные контролы камеры и трансформации объектов;  

- вспомогательные объекты для отображения осей и элементов сцены;

- гизмо осей камеры;  

- утилиты, используемые внутри 3D-редактора Planara;

- готовые примитивы для интеграции с `@planara/core`.

## Использование

Пример подключения гизмо осей камеры:

```ts
import { CameraAxesGizmo } from '@planara/three';

const gizmo = new CameraAxesGizmo(renderer, camera, {
  size: 80,
  margin: 16,
  animationDuration: 300,
});

gizmo.render(width, height);
```

Гизмо можно временно скрывать:

```ts
gizmo.setVisible(false);
```

и снова отображать:

```ts
gizmo.setVisible(true);
```

## Расширенные контролы

Пакет также предоставляет расширения стандартных контролов Three.js, используемые в редакторе.

```ts
import { OrbitWithState, ModelingTransformControls } from '@planara/three';
```

`OrbitWithState` используется для управления камерой и отслеживания состояния взаимодействия пользователя.

`ModelingTransformControls` используется для трансформации объектов сцены и интеграции с инструментами редактирования.
