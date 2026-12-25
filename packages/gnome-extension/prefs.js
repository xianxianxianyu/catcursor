import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const BITAN_PAUL_URL = 'https://www.behance.net/bitanpaul';

export default class CatCursorPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const page = new Adw.PreferencesPage({
      title: 'catcursor',
      icon_name: 'input-mouse-symbolic',
    });

    const configGroup = new Adw.PreferencesGroup({
      title: 'Shared Settings Sync',
      description:
        'Use the top-bar paw tray menu for instant switching, or edit the shared cross-platform JSON config.',
    });

    const configPath = GLib.build_filenamev([
      GLib.get_user_config_dir(),
      'catcursor',
      'settings.json',
    ]);

    const pathRow = new Adw.ActionRow({
      title: 'Config File Path',
      subtitle: configPath,
    });
    configGroup.add(pathRow);

    const petsRow = new Adw.ActionRow({
      title: 'Built-in Procedural Pets (6)',
      subtitle: 'black-cat · orange-tabby · shiba-corgi · lop-bunny · red-fox · capybara',
    });
    configGroup.add(petsRow);

    page.add(configGroup);

    const aboutGroup = new Adw.PreferencesGroup({
      title: 'Acknowledgements / 致谢',
      description: '本项目创意与视觉原型致敬原创作者 Bitan Paul',
    });

    const creditRow = new Adw.ActionRow({
      title: 'Original Creator: Bitan Paul',
      subtitle: BITAN_PAUL_URL,
    });
    const openBtn = new Gtk.Button({
      label: 'Open Behance',
      valign: Gtk.Align.CENTER,
    });
    openBtn.connect('clicked', () => {
      Gio.AppInfo.launch_default_for_uri(BITAN_PAUL_URL, null);
    });
    creditRow.add_suffix(openBtn);
    creditRow.activatable_widget = openBtn;
    aboutGroup.add(creditRow);

    page.add(aboutGroup);
    window.add(page);
  }
}
