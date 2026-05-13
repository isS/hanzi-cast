export class RecentChars {
  private items: string[] = [];
  constructor(private readonly max: number) {}

  push(ch: string): void {
    this.items = this.items.filter((x) => x !== ch);
    this.items.unshift(ch);
    if (this.items.length > this.max) this.items.length = this.max;
  }

  list(): string[] {
    return [...this.items];
  }
}
