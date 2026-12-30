/** Is the GM looking at a place that shows the damage players send? Then it needn't be announced too. */
let watching = 0;
export function watchHits(): () => void {
  watching++;
  return () => {
    watching--;
  };
}
export const hitsWatched = (): boolean => watching > 0;
