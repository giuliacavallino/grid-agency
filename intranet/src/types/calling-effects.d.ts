// @azure/communication-calling-effects liefert Typen, die über das
// "exports"-Feld nicht auflösbar sind; hier nur, was GRID Meet nutzt.
declare module "@azure/communication-calling-effects" {
  export const DeepNoiseSuppressionEffect: new () => import("@azure/communication-calling").DeepNoiseSuppressionEffect;
  export const EchoCancellationEffect: new () => import("@azure/communication-calling").EchoCancellationEffect;
}
