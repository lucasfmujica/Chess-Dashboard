/**
 * Traspaso del drill a practicar desde "Repetidas" hacia Cálculo.
 *
 * Vive fuera de React porque `ChessDashboard` envuelve las pestañas en
 * `<div key={activeTab}>`: pasar de `drills-repetidas` a `drills` remonta
 * `DrillsHubTab` y cualquier estado local se pierde. `peek` no consume (el
 * doble montaje de StrictMode no lo pierde); `DrillsHubTab` lo suelta en un
 * efecto de montaje, así no queda pegado para la próxima vez que se entra.
 */
let pendingDrillId: string | null = null;

export const requestPracticeDrill = (id: string): void => {
  pendingDrillId = id;
};

export const peekPracticeDrill = (): string | null => pendingDrillId;

export const clearPracticeDrill = (): void => {
  pendingDrillId = null;
};
