/** The keys bound to opening the popup, or "" when none are set. */
export function findSaveShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "_execute_action")?.shortcut ?? "";
}

/** The keys bound to the global search, or "" when none are set. */
export function findSearchShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "open-search")?.shortcut ?? "";
}
