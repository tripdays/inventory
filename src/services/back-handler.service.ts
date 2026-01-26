import { Injectable } from '@angular/core';

// A handler can return true to indicate it has handled the back action,
// or false to let it propagate.
// Fix: Allow BackHandler to return a Promise<boolean> to support async operations like confirmation dialogs.
export type BackHandler = () => Promise<boolean> | boolean;

@Injectable({
  providedIn: 'root',
})
export class BackHandlerService {
  private handlers: BackHandler[] = [];

  // Pushes a handler to the stack.
  push(handler: BackHandler) {
    this.handlers.push(handler);
  }

  // Removes a specific handler function from the stack.
  // This is important for cleanup when a component/state is destroyed.
  remove(handler: BackHandler) {
    const index = this.handlers.lastIndexOf(handler);
    if (index > -1) {
      this.handlers.splice(index, 1);
    }
  }

  /**
   * Tries to handle the back action by calling the last registered handler.
   * @returns `true` if a handler consumed the event, `false` otherwise.
   */
  // Fix: Made handleBack async to correctly await the result of potentially async handlers.
  async handleBack(): Promise<boolean> {
    if (this.handlers.length > 0) {
      // Get the last handler without removing it.
      const lastHandler = this.handlers[this.handlers.length - 1];
      // The handler is responsible for its own logic and for removing itself if needed.
      return await lastHandler();
    }
    return false;
  }
}