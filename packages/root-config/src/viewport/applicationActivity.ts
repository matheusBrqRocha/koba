import { pathToActiveWhen } from 'single-spa';

type ActivityEntry = string | ((location: Location) => boolean);
type Activity = ActivityEntry | readonly ActivityEntry[];

export const matchesApplicationActivity = (
  activity: Activity,
  location: Location
): boolean => {
  const entries = Array.isArray(activity) ? activity : [activity];
  return entries.some((entry) =>
    typeof entry === 'function'
      ? entry(location)
      : pathToActiveWhen(entry)(location)
  );
};

export const guardApplicationActivity = (
  activity: Activity,
  isBlocked: (location: Location) => boolean
): ((location: Location) => boolean) =>
  (location) =>
    !isBlocked(location) && matchesApplicationActivity(activity, location);
