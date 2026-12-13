import * as C from './calls.js';

/** planInputs of a fixture bundle, its base the model's plan (memory model), its roads (the test's own: the page reads
 *  none of a bundle) beside them. */
export const inputsOf = (b, data) => ({ ...C.planInputs(b, data, b.roads?.base ?? null), roads: b.roads });
