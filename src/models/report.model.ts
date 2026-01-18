export interface DeletionLog<T> {
  item: T;
  deletedBy: string;
  deletedOn: string;
}

export interface ReversalLog<T> {
  item: T;
  reversedBy: string;
  reversedOn: string;
  reason: string;
}
