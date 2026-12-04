// @ts-check
// Classic-era Finder menus (lazy): the System 6.0.8 Finder rows (owner
// decision 10), with Get Privileges left out (no AppleShare) and the product's
// own commands in a trailing group. menus.js asks for this module the first
// time a classic era draws the Finder's menu bar and keeps finderMenus until it
// is in. It reads the shared menu helpers and rows from menus.js.
(function () {
  /**
   * One row of the shared menu sets (menus.js): an action row, a separator or
   * a submenu. The fields this file reads are the action and label keys.
 */
type FinderMenuRow={ action?: string; labelKey?: string; shortcutId?: string; conditionId?: string; type?: string; };
  /** One Finder menu set, with rows viewed through the fields above.
 */
type FinderMenuRecord={ id: string; labelKey: string; items: FinderMenuRow[]; };
  const rows = (menuIndex: number, ...actions: string[]) => actions.map((action) => (
    action === "-" ? window.menuSeparator : (((finderMenus[menuIndex] as FinderMenuRecord)).items.find((row) => row.action === action) as FinderMenuRow)
  ));
  // Print Directory… and Erase Disk… carry the System 6 ellipsis; the modern
  // Finder rows keep their own labels.
  const relabel = (labelKeys: Record<string,string>) => (row: FinderMenuRow) => (labelKeys[(row.action as string)] ? { ...row, labelKey: labelKeys[(row.action as string)] } : row);
  const finderClassicMenus = [
    window.menu("file", "menu_file", [
      window.menuItem("new-folder", "new_folder", "new-folder-classic"),
      ...rows(0, "open-menu-selection"),
      // Print prints the open document, so the Finder dims it.
      window.menuItem("print-current", "print_item"),
      ...rows(0, "close-active-window", "-", "open-file-info", "duplicate-selection", "put-away", "-", "page-setup", "print-directory", "-",
        "eject-menu-selection", "-", "make-alias", "rename-file", "hand-to-clio", "move-file-trash", "insert-text-disk",
        "open-demo-disks", "open-project-overview").map(relabel({ "print-directory": "print_directory_classic" })),
    ]),
    window.menu("edit", "menu_edit", [
      ...editBasics.map(relabel({ "clear-edit": "edit_clear" })),
      window.menuSeparator,
      window.menuItem("show-clipboard", "show_clipboard"),
    ]),
    finderMenus[2],
    finderMenus[3],
    window.menu("special", "menu_special", [
      window.menuItem("finder-clean-up", "clean_up_desktop"),
      ...rows(5, "empty-trash", "erase-disk", "set-startup-project").map(relabel({ "erase-disk": "erase_disk_classic" })),
      window.menuSeparator,
      ...systemSpecialItems.slice(-2),
      window.menuSeparator,
      ...rows(5, "open-theme-lab", "window-browse", "windowshade-arrange-menu"),
      ...systemSpecialItems.slice(0, -3),
    ]),
  ];
  lazyApplicationMenuSets.set("finderClassic", finderClassicMenus);
  window.AISystem6FinderMenusLoaded = true;
})();
