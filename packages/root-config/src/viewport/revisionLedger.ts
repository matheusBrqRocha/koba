export class ViewportRevisionLedger {
  private revisionValue = 0;
  private routeEpoch = 0;
  private readonly revisionRouteEpoch = new Map<number, number>();

  get revision(): number {
    return this.revisionValue;
  }

  beginSession(): void {
    this.revisionValue = 0;
    this.routeEpoch += 1;
    this.revisionRouteEpoch.clear();
  }

  advanceRoute(): void {
    this.routeEpoch += 1;
  }

  recordSnapshot(): number {
    this.revisionValue += 1;
    this.revisionRouteEpoch.set(this.revisionValue, this.routeEpoch);
    if (this.revisionRouteEpoch.size > 20) {
      const oldest = this.revisionRouteEpoch.keys().next().value;
      if (oldest !== undefined) {
        this.revisionRouteEpoch.delete(oldest);
      }
    }
    return this.revisionValue;
  }

  isCurrentSnapshot(revision: number): boolean {
    return revision === this.revisionValue;
  }

  belongsToCurrentRoute(revision: number): boolean {
    return this.revisionRouteEpoch.get(revision) === this.routeEpoch;
  }
}

export const applyAndAcknowledgeLatestSnapshot = async ({
  revision,
  apply,
  isCurrent,
  acknowledge
}: {
  readonly revision: number;
  readonly apply: () => void | Promise<void>;
  readonly isCurrent: (revision: number) => boolean;
  readonly acknowledge: (revision: number) => void;
}): Promise<void> => {
  await apply();
  if (isCurrent(revision)) {
    acknowledge(revision);
  }
};
