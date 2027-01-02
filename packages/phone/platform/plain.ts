/**
 * What a widget is told goes through a list of the system that knows no "nothing": Android then keeps none of it, and an iPhone closes the app
 * over it. So what is null is not there at all.
 */
export const plain = <T extends object>(says: T): T =>
  JSON.parse(JSON.stringify(says, (_, value) => (value === null ? undefined : value))) as T;
