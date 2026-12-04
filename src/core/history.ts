import type { NeonDocument } from './model';
export class DocumentHistory {
  past: NeonDocument[] = [];
  future: NeonDocument[] = [];
  private checkpoint?: NeonDocument;
  begin(doc: NeonDocument) {
    if (!this.checkpoint) this.checkpoint = structuredClone(doc);
  }
  commit(doc: NeonDocument) {
    if (this.checkpoint && JSON.stringify(this.checkpoint) !== JSON.stringify(doc)) {
      this.past.push(this.checkpoint);
      if (this.past.length > 100) this.past.shift();
      this.future = [];
    }
    this.checkpoint = undefined;
  }
  undo(doc: NeonDocument) {
    this.commit(doc);
    const previous = this.past.pop();
    if (!previous) return doc;
    this.future.push(structuredClone(doc));
    return previous;
  }
  redo(doc: NeonDocument) {
    const next = this.future.pop();
    if (!next) return doc;
    this.past.push(structuredClone(doc));
    return next;
  }
  clear() {
    this.past = [];
    this.future = [];
    this.checkpoint = undefined;
  }
}
