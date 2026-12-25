import { Setting } from "obsidian";
import type YaaePlugin from "../../main";
import { POS_CATEGORIES } from "../types";
import type { POSCategory, CustomWordList } from "../types";
import { createCollapsibleSection } from "../settings/collapsible-section";
import { STOCK_PHRASES_LIST } from "./stock-phrases";

/** Human-readable labels for POS categories */
const POS_LABELS: Record<POSCategory, string> = {
  adjective: "Adjectives",
  noun: "Nouns",
  adverb: "Adverbs",
  verb: "Verbs",
  conjunction: "Conjunctions",
};

/**
 * Adds prose highlighting settings to a container element.
 * Called from the main plugin's PluginSettingTab.display().
 */
export function renderProseHighlightSettings(
  containerEl: HTMLElement,
  plugin: YaaePlugin,
  expandedSections: Set<string>,
): void {
  const settings = plugin.settings.proseHighlight;

  // --- Prose Highlighting section ---
  const proseContent = createCollapsibleSection(
    containerEl,
    expandedSections,
    "writing-prose",
    "Prose highlighting",
    true,
  );

  proseContent.createEl("p", {
    text: "Color-code words by part of speech, inspired by iA Writer.",
    cls: "setting-item-description",
  });

  // Master toggle
  new Setting(proseContent)
    .setName("Enable prose highlighting")
    .setDesc(
      "Color-code adjectives, nouns, adverbs, verbs, and conjunctions in the editor.",
    )
    .addToggle((toggle) =>
      toggle.setValue(settings.enabled).onChange(async (value) => {
        settings.enabled = value;
        await plugin.saveSettings();
        plugin.toggleHighlighting(value);
      }),
    );

  // Reading View toggle
  new Setting(proseContent)
    .setName("Highlight in reading view")
    .setDesc(
      "Also apply prose highlighting when viewing notes in Reading View.",
    )
    .addToggle((toggle) =>
      toggle.setValue(settings.readingViewEnabled).onChange(async (value) => {
        settings.readingViewEnabled = value;
        await plugin.saveSettings();
      }),
    );

  // Headings toggle (default off — heading text is chrome, not prose)
  new Setting(proseContent)
    .setName("Highlight inside headings")
    .setDesc(
      "Tag parts of speech in heading text too. Off by default — a colored " +
        "word inside a heading tends to fight the heading’s own styling.",
    )
    .addToggle((toggle) =>
      toggle
        .setValue(settings.highlightInsideHeadings ?? false)
        .onChange(async (value) => {
          settings.highlightInsideHeadings = value;
          await plugin.saveSettings();
          plugin.refreshHighlighting();
        }),
    );

  // Pronoun contraction mode toggle (default off — Mode A)
  new Setting(proseContent)
    .setName("Color pronoun contractions")
    .setDesc(
      "Color contractions like I'm, it's, and they're whole as verbs. Off by " +
        "default; negative contractions (don't, can't, ain't) and let's always color.",
    )
    .addToggle((toggle) =>
      toggle
        .setValue(settings.highlightContractions ?? false)
        .onChange(async (value) => {
          settings.highlightContractions = value;
          await plugin.saveSettings();
          plugin.refreshHighlighting();
        }),
    );

  // Weak-verb spotlight toggle (default off)
  new Setting(proseContent)
    .setName("Spotlight weak 'be' verbs")
    .setDesc(
      "Dim and lightly underline forms of 'be' (am, is, are, was, were, be, " +
        "been, being, ain't) so stronger action verbs stand out.",
    )
    .addToggle((toggle) =>
      toggle
        .setValue(settings.spotlightWeakVerbs ?? false)
        .onChange(async (value) => {
          settings.spotlightWeakVerbs = value;
          await plugin.saveSettings();
          plugin.refreshHighlighting();
        }),
    );

  // --- Parts of Speech section ---
  const posContent = createCollapsibleSection(
    containerEl,
    expandedSections,
    "writing-pos",
    "Parts of speech",
  );

  const hint = posContent.createEl("p", { cls: "setting-item-description" });
  hint.appendText(
    "Toggle which categories highlight. Customize colors via the ",
  );
  hint.createEl("strong", { text: "Style Settings" });
  hint.appendText(" plugin, or override ");
  hint.createEl("code", { text: "--yaae-pos-*-color-light" });
  hint.appendText(" / ");
  hint.createEl("code", { text: "-dark" });
  hint.appendText(" in your theme or CSS snippet.");

  for (const cat of POS_CATEGORIES) {
    const catSettings = settings.categories[cat];

    new Setting(posContent).setName(POS_LABELS[cat]).addToggle((toggle) =>
      toggle.setValue(catSettings.enabled).onChange(async (value) => {
        catSettings.enabled = value;
        await plugin.saveSettings();
        plugin.refreshHighlighting();
      }),
    );
  }

  // --- Custom Word Lists section ---
  const wordListContent = createCollapsibleSection(
    containerEl,
    expandedSections,
    "writing-wordlists",
    "Custom word lists",
  );

  wordListContent.createEl("p", {
    text: "Define named groups of words to highlight with custom colors.",
    cls: "setting-item-description",
  });

  renderCustomWordLists(wordListContent, plugin);
}

function renderCustomWordLists(
  containerEl: HTMLElement,
  plugin: YaaePlugin,
): void {
  const settings = plugin.settings.proseHighlight;
  const listContainer = containerEl.createDiv("yaae-word-lists-container");

  function redraw() {
    listContainer.empty();

    for (let i = 0; i < settings.customWordLists.length; i++) {
      const list = settings.customWordLists[i];
      renderWordListEntry(listContainer, plugin, list, i, redraw);
    }

    // Add list and preset buttons
    new Setting(listContainer)
      .setName("Add word list")
      .addButton((btn) =>
        btn.setButtonText("+ Stock Phrases Preset").onClick(async () => {
          settings.customWordLists = [
            ...settings.customWordLists,
            {
              name: "Stock phrases",
              words: [...STOCK_PHRASES_LIST],
              color: "#d97706",
              enabled: true,
              caseSensitive: false,
            },
          ];
          await plugin.saveSettings();
          plugin.refreshStyles();
          plugin.recompileWordLists();
          plugin.refreshHighlighting();
          redraw();
        }),
      )
      .addButton((btn) =>
        btn
          .setButtonText("+ New List")
          .setCta()
          .onClick(async () => {
            settings.customWordLists = [
              ...settings.customWordLists,
              {
                name: `List ${settings.customWordLists.length + 1}`,
                words: [],
                color: "#666666",
                enabled: true,
                caseSensitive: false,
              },
            ];
            await plugin.saveSettings();
            plugin.refreshStyles();
            plugin.recompileWordLists();
            redraw();
          }),
      );
  }

  redraw();
}

function renderWordListEntry(
  containerEl: HTMLElement,
  plugin: YaaePlugin,
  list: CustomWordList,
  index: number,
  redraw: () => void,
): void {
  const settings = plugin.settings.proseHighlight;
  const wrapper = containerEl.createDiv("yaae-word-list-entry");

  // Header row: name + toggle + color + delete
  const header = new Setting(wrapper).setName(list.name).addToggle((toggle) =>
    toggle.setValue(list.enabled).onChange(async (value) => {
      list.enabled = value;
      await plugin.saveSettings();
      plugin.refreshHighlighting();
      plugin.recompileWordLists();
    }),
  );

  // Color picker
  const colorInput = header.controlEl.createEl("input", {
    type: "color",
    cls: "yaae-list-color",
    value: list.color,
  });
  colorInput.addEventListener("input", async () => {
    list.color = colorInput.value;
    await plugin.saveSettings();
    plugin.refreshStyles();
  });

  // Delete button
  header.addButton((btn) =>
    btn
      .setIcon("trash")
      .setWarning()
      .onClick(async () => {
        settings.customWordLists.splice(index, 1);
        await plugin.saveSettings();
        plugin.refreshStyles();
        plugin.recompileWordLists();
        plugin.refreshHighlighting();
        redraw();
      }),
  );

  // List name editor
  new Setting(wrapper).setName("Name").addText((text) =>
    text.setValue(list.name).onChange(async (value) => {
      list.name = value;
      await plugin.saveSettings();
      plugin.refreshStyles();
      plugin.recompileWordLists();
    }),
  );

  // Words editor (textarea)
  new Setting(wrapper)
    .setName("Words")
    .setDesc("One word or phrase per line, or comma-separated.")
    .addTextArea((area) => {
      area.inputEl.addClass("yaae-words-textarea");
      area.inputEl.rows = 4;
      area.setValue(list.words.join("\n")).onChange(async (value) => {
        // Split on newlines or commas, trim whitespace
        list.words = value
          .split(/[\n,]/)
          .map((w) => w.trim())
          .filter((w) => w.length > 0);
        await plugin.saveSettings();
        plugin.recompileWordLists();
        plugin.refreshHighlighting();
      });
    });

  // Case sensitivity toggle
  new Setting(wrapper)
    .setName("Case sensitive")
    .setDesc("Match exact capitalization.")
    .addToggle((toggle) =>
      toggle.setValue(list.caseSensitive).onChange(async (value) => {
        list.caseSensitive = value;
        await plugin.saveSettings();
        plugin.recompileWordLists();
        plugin.refreshHighlighting();
      }),
    );
}
