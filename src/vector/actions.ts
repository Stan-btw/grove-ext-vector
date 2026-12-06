import type { ShapeType, VectorTool } from './types';

export type ActionGroup =
  | 'Outils'
  | 'Édition'
  | 'Affichage'
  | 'Insertion'
  | 'Pages'
  | 'Composants'
  | 'Fichier'
  | 'Aide';

export interface Action {
  id: string;
  label: string;
  description?: string;
  group: ActionGroup;
  keywords?: string[];
  shortcut?: string;
  disabled?: boolean;
  when?: (ctx: ActionContext) => boolean;
  run: (ctx: ActionContext) => void;
}

export interface ActionContext {
  state: {
    selectedCount: number;
    selectedTypes: Set<ShapeType>;
    tool: VectorTool;
    pageCount: number;
    canUndo: boolean;
    canRedo: boolean;
    activePageId: string;
    chatOpen: boolean;
    devMode: boolean;
    auditOpen: boolean;
  };
  actions: any; // Will be typed as EditorActions when context is loaded
  close: () => void;
}

export const ACTIONS: Action[] = [
  // --- Outils ---
  {
    id: 'tool.select',
    label: 'Sélectionner',
    description: 'Activer l\'outil de sélection standard',
    group: 'Outils',
    shortcut: 'V',
    keywords: ['select', 'outil', 'pointeur', 'selectionner'],
    run: (ctx) => ctx.actions.setTool('select'),
  },
  {
    id: 'tool.frame',
    label: 'Cadre (Frame)',
    description: 'Insérer un cadre pour contenir d\'autres formes',
    group: 'Outils',
    shortcut: 'F',
    keywords: ['frame', 'cadre', 'artboard', 'plan de travail'],
    run: (ctx) => ctx.actions.setTool('frame'),
  },
  {
    id: 'tool.rect',
    label: 'Rectangle',
    description: 'Dessiner un rectangle ou un carré',
    group: 'Outils',
    shortcut: 'R',
    keywords: ['rect', 'rectangle', 'carre', 'box'],
    run: (ctx) => ctx.actions.setTool('rect'),
  },
  {
    id: 'tool.ellipse',
    label: 'Ellipse',
    description: 'Dessiner une ellipse ou un cercle',
    group: 'Outils',
    shortcut: 'O',
    keywords: ['ellipse', 'cercle', 'rond', 'oval'],
    run: (ctx) => ctx.actions.setTool('ellipse'),
  },
  {
    id: 'tool.polygon',
    label: 'Polygone',
    description: 'Dessiner un polygone à n côtés',
    group: 'Outils',
    shortcut: 'G',
    keywords: ['polygon', 'polygone', 'triangle', 'hexagone'],
    run: (ctx) => ctx.actions.setTool('polygon'),
  },
  {
    id: 'tool.star',
    label: 'Étoile',
    description: 'Dessiner une forme d\'étoile personnalisable',
    group: 'Outils',
    shortcut: 'S',
    keywords: ['star', 'etoile'],
    run: (ctx) => ctx.actions.setTool('star'),
  },
  {
    id: 'tool.line',
    label: 'Ligne',
    description: 'Tracer une ligne droite',
    group: 'Outils',
    shortcut: 'L',
    keywords: ['line', 'ligne', 'trait'],
    run: (ctx) => ctx.actions.setTool('line'),
  },
  {
    id: 'tool.pen',
    label: 'Plume',
    description: 'Tracer des courbes de Bézier vectorielles complexes',
    group: 'Outils',
    shortcut: 'P',
    keywords: ['pen', 'plume', 'vector', 'path', 'courbe', 'bezier'],
    run: (ctx) => ctx.actions.setTool('pen'),
  },
  {
    id: 'tool.text',
    label: 'Texte',
    description: 'Insérer un calque de texte',
    group: 'Outils',
    shortcut: 'T',
    keywords: ['text', 'texte', 'ecrire', 'font'],
    run: (ctx) => ctx.actions.setTool('text'),
  },
  {
    id: 'tool.pan',
    label: 'Déplacer la vue (Pan)',
    description: 'Naviguer dans le plan de travail à la main',
    group: 'Outils',
    shortcut: 'H',
    keywords: ['pan', 'deplacer', 'main', 'scroll', 'panoramique'],
    run: (ctx) => ctx.actions.setTool('pan'),
  },
  {
    id: 'tool.pencil',
    label: 'Crayon',
    description: 'Dessiner un tracé à main levée',
    group: 'Outils',
    shortcut: '⇧P',
    keywords: ['pencil', 'crayon', 'dessin libre', 'freehand'],
    run: (ctx) => ctx.actions.setTool('pencil'),
  },
  {
    id: 'tool.arrow',
    label: 'Flèche',
    description: 'Dessiner une ligne avec une pointe de flèche',
    group: 'Outils',
    shortcut: '⇧L',
    keywords: ['arrow', 'fleche', 'pointeur'],
    run: (ctx) => ctx.actions.setTool('arrow'),
  },

  // --- Édition ---
  {
    id: 'edit.undo',
    label: 'Annuler',
    description: 'Annuler la dernière action',
    group: 'Édition',
    shortcut: '⌘Z',
    keywords: ['undo', 'annuler', 'retour'],
    when: (ctx) => ctx.state.canUndo,
    run: (ctx) => ctx.actions.undo(),
  },
  {
    id: 'edit.redo',
    label: 'Rétablir',
    description: 'Rétablir l\'action annulée',
    group: 'Édition',
    shortcut: '⇧⌘Z',
    keywords: ['redo', 'retablir', 'refaire'],
    when: (ctx) => ctx.state.canRedo,
    run: (ctx) => ctx.actions.redo(),
  },
  {
    id: 'edit.duplicate',
    label: 'Dupliquer la sélection',
    description: 'Créer une copie des formes sélectionnées',
    group: 'Édition',
    shortcut: '⌘D',
    keywords: ['duplicate', 'dupliquer', 'cloner', 'copie'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.duplicateSelection(),
  },
  {
    id: 'selectAll',
    label: 'Tout sélectionner',
    description: 'Sélectionner tous les éléments non verrouillés',
    group: 'Édition',
    shortcut: '⌘A',
    keywords: ['select all', 'tout selectionner', 'tout'],
    run: (ctx) => ctx.actions.selectAll(),
  },
  {
    id: 'copy',
    label: 'Copier',
    description: 'Copier la sélection dans le presse-papiers',
    group: 'Édition',
    shortcut: '⌘C',
    keywords: ['copy', 'copier'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.copySelection(),
  },
  {
    id: 'cut',
    label: 'Couper',
    description: 'Couper la sélection vers le presse-papiers',
    group: 'Édition',
    shortcut: '⌘X',
    keywords: ['cut', 'couper'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.cutSelection(),
  },
  {
    id: 'paste',
    label: 'Coller',
    description: 'Coller le contenu du presse-papiers',
    group: 'Édition',
    shortcut: '⌘V',
    keywords: ['paste', 'coller'],
    run: (ctx) => ctx.actions.pasteClipboard(),
  },
  {
    id: 'group',
    label: 'Grouper la sélection',
    description: 'Rassembler les formes sélectionnées dans un groupe',
    group: 'Édition',
    shortcut: '⌘G',
    keywords: ['group', 'grouper', 'dossier', 'assembler'],
    when: (ctx) => ctx.state.selectedCount >= 2,
    run: (ctx) => ctx.actions.groupSelection(),
  },
  {
    id: 'ungroup',
    label: 'Dégrouper',
    description: 'Séparer le groupe sélectionné en éléments individuels',
    group: 'Édition',
    shortcut: '⇧⌘G',
    keywords: ['ungroup', 'degrouper', 'dissoudre', 'separer'],
    when: (ctx) => ctx.state.selectedTypes.has('group'),
    run: (ctx) => ctx.actions.ungroupSelection(),
  },
  {
    id: 'lock',
    label: 'Verrouiller la sélection',
    description: 'Verrouiller les formes pour empêcher leur édition',
    group: 'Édition',
    shortcut: '⇧⌘L',
    keywords: ['lock', 'verrouiller', 'bloquer'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.lockSelection(),
  },
  {
    id: 'hide',
    label: 'Masquer la sélection',
    description: 'Masquer temporairement les formes sélectionnées',
    group: 'Édition',
    shortcut: '⇧⌘H',
    keywords: ['hide', 'masquer', 'invisible', 'cacher'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.hideSelection(),
  },
  {
    id: 'flipH',
    label: 'Retourner horizontalement',
    description: 'Retourner la sélection horizontalement (effet miroir)',
    group: 'Édition',
    shortcut: '⇧H',
    keywords: ['flip', 'retourner', 'horizontal', 'miroir', 'retourner horizontalement'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.flipSelection('h'),
  },
  {
    id: 'flipV',
    label: 'Retourner verticalement',
    description: 'Retourner la sélection verticalement (effet miroir)',
    group: 'Édition',
    shortcut: '⇧V',
    keywords: ['flip', 'retourner', 'vertical', 'miroir', 'retourner verticalement'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.flipSelection('v'),
  },
  {
    id: 'bringForward',
    label: 'Avancer',
    description: 'Avancer la sélection d\'un niveau dans la pile',
    group: 'Édition',
    shortcut: '⌘]',
    keywords: ['bring forward', 'avancer', 'monter', 'plan', 'ordre'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.reorderSelection(1),
  },
  {
    id: 'sendBackward',
    label: 'Reculer',
    description: 'Reculer la sélection d\'un niveau dans la pile',
    group: 'Édition',
    shortcut: '⌘[',
    keywords: ['send backward', 'reculer', 'descendre', 'plan', 'ordre'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.reorderSelection(-1),
  },
  {
    id: 'bringToFront',
    label: 'Mettre au premier plan',
    description: 'Mettre la sélection tout en haut de la pile',
    group: 'Édition',
    shortcut: ']',
    keywords: ['bring to front', 'premier plan', 'haut', 'ordre'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.reorderSelection(1, true),
  },
  {
    id: 'sendToBack',
    label: 'Mettre à l\'arrière-plan',
    description: 'Mettre la sélection tout en bas de la pile',
    group: 'Édition',
    shortcut: '[',
    keywords: ['send to back', 'arriere-plan', 'bas', 'ordre'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.reorderSelection(-1, true),
  },

  // --- Affichage ---
  {
    id: 'view.zoomIn',
    label: 'Zoom avant',
    description: 'Grossir l\'affichage',
    group: 'Affichage',
    shortcut: '⌘+',
    keywords: ['zoom in', 'zoom avant', 'grossir', 'plus'],
    run: (ctx) => ctx.actions.zoomBy(1.25),
  },
  {
    id: 'view.zoomOut',
    label: 'Zoom arrière',
    description: 'Réduire l\'affichage',
    group: 'Affichage',
    shortcut: '⌘-',
    keywords: ['zoom out', 'zoom arriere', 'retrecir', 'moins'],
    run: (ctx) => ctx.actions.zoomBy(0.8),
  },
  {
    id: 'view.fit',
    label: 'Ajuster la vue',
    description: 'Centrer et ajuster la vue sur l\'ensemble des formes',
    group: 'Affichage',
    shortcut: '⌘0',
    keywords: ['fit', 'ajuster', 'centrer', 'vue', 'voir tout'],
    run: (ctx) => ctx.actions.fitView(),
  },
  {
    id: 'view.zoom100',
    label: 'Zoom à 100%',
    description: 'Réinitialiser le zoom à la taille réelle',
    group: 'Affichage',
    shortcut: '⇧0',
    keywords: ['zoom 100', 'taille reelle', '100%'],
    run: (ctx) => ctx.actions.zoomTo100(),
  },
  {
    id: 'view.zoomSelection',
    label: 'Zoomer sur la sélection',
    description: 'Ajuster la vue sur les formes sélectionnées',
    group: 'Affichage',
    shortcut: '⇧2',
    keywords: ['zoom selection', 'zoomer sur la selection', 'focus'],
    when: (ctx) => ctx.state.selectedCount > 0,
    run: (ctx) => ctx.actions.zoomToSelection(),
  },
  {
    id: 'view.toggleDevMode',
    label: 'Basculer le Dev Mode',
    description: 'Afficher ou masquer l\'inspecteur de code SVG',
    group: 'Affichage',
    keywords: ['dev mode', 'code', 'svg', 'developpeur', 'inspecteur'],
    run: (ctx) => ctx.actions.setDevMode(!ctx.state.devMode),
  },
  {
    id: 'view.toggleAudit',
    label: 'Basculer l’audit du design',
    description: 'Lint, contraste, grille, palette, typographie et tokens',
    group: 'Affichage',
    keywords: ['audit', 'lint', 'analyse', 'analyse design', 'tokens', 'contraste', 'accessibilite'],
    run: (ctx) => ctx.actions.toggleAudit(),
  },
  {
    id: 'view.applySafeFixes',
    label: 'Appliquer les corrections sûres',
    description: 'Lier les couleurs aux tokens et arrondir les pixels, sans changer le design',
    group: 'Édition',
    keywords: ['lint fix', 'corriger', 'corrections', 'tokens', 'pixel perfect'],
    run: (ctx) => ctx.actions.applyAuditFixes('safe'),
  },
  {
    id: 'view.applySuggestionFixes',
    label: 'Appliquer les suggestions de lint',
    description: 'Aligner espacements et rayons, agrandir le texte, convertir les groupes',
    group: 'Édition',
    keywords: ['lint suggestion', 'suggestion', 'corriger', 'espacement', 'rayon'],
    run: (ctx) => ctx.actions.applyAuditFixes('suggestions'),
  },
  {
    id: 'view.toggleChat',
    label: 'Basculer l\'assistant IA',
    description: 'Ouvrir ou fermer le panneau de chat avec l\'assistant de design',
    group: 'Affichage',
    keywords: ['chat', 'ia', 'assistant', 'copilot', 'converser'],
    run: (ctx) => ctx.actions.setChatOpen(!ctx.state.chatOpen),
  },

  // --- Insertion ---
  {
    id: 'insert.frame',
    label: 'Insérer un cadre prédéfini',
    description: 'Créer un cadre aux dimensions standard (iPhone, Desktop...)',
    group: 'Insertion',
    keywords: ['insert frame', 'inserer cadre', 'presets', 'gabarit'],
    disabled: true,
    run: () => {},
  },
  {
    id: 'insert.booleanUnion',
    label: 'Union booléenne',
    description: 'Fusionner les formes sélectionnées en un seul tracé',
    group: 'Insertion',
    keywords: ['union', 'combiner', 'fusionner', 'boolean'],
    when: (ctx) =>
      ctx.state.selectedCount >= 2 &&
      Array.from(ctx.state.selectedTypes).every(
        (t) => t === 'rect' || t === 'ellipse' || t === 'path'
      ),
    run: (ctx) => ctx.actions.applyBoolean('union'),
  },
  {
    id: 'insert.booleanSubtract',
    label: 'Soustraction booléenne',
    description: 'Soustraire les formes supérieures de la forme du bas',
    group: 'Insertion',
    keywords: ['subtract', 'soustraction', 'decouper', 'boolean'],
    when: (ctx) =>
      ctx.state.selectedCount >= 2 &&
      Array.from(ctx.state.selectedTypes).every(
        (t) => t === 'rect' || t === 'ellipse' || t === 'path'
      ),
    run: (ctx) => ctx.actions.applyBoolean('subtract'),
  },
  {
    id: 'insert.booleanIntersect',
    label: 'Intersection booléenne',
    description: 'Conserver uniquement les zones d\'intersection des formes',
    group: 'Insertion',
    keywords: ['intersect', 'intersection', 'commun', 'boolean'],
    when: (ctx) =>
      ctx.state.selectedCount >= 2 &&
      Array.from(ctx.state.selectedTypes).every(
        (t) => t === 'rect' || t === 'ellipse' || t === 'path'
      ),
    run: (ctx) => ctx.actions.applyBoolean('intersect'),
  },
  {
    id: 'insert.booleanExclude',
    label: 'Exclusion booléenne',
    description: 'Conserver uniquement les zones non superposées des formes (XOR)',
    group: 'Insertion',
    keywords: ['exclude', 'exclusion', 'xor', 'boolean'],
    when: (ctx) =>
      ctx.state.selectedCount >= 2 &&
      Array.from(ctx.state.selectedTypes).every(
        (t) => t === 'rect' || t === 'ellipse' || t === 'path'
      ),
    run: (ctx) => ctx.actions.applyBoolean('exclude'),
  },

  // --- Pages ---
  {
    id: 'page.new',
    label: 'Nouvelle page',
    description: 'Créer une nouvelle page vierge dans le fichier',
    group: 'Pages',
    keywords: ['new page', 'nouvelle page', 'ajouter page', 'page'],
    run: (ctx) => ctx.actions.addPage(),
  },
  {
    id: 'page.delete',
    label: 'Supprimer la page courante',
    description: 'Supprimer définitivement la page active',
    group: 'Pages',
    keywords: ['delete page', 'supprimer page', 'retirer page'],
    when: (ctx) => ctx.state.pageCount > 1,
    run: (ctx) => ctx.actions.deletePage(ctx.state.activePageId),
  },
  {
    id: 'page.duplicate',
    label: 'Dupliquer la page courante',
    description: 'Créer une copie exacte de la page active',
    group: 'Pages',
    keywords: ['duplicate page', 'dupliquer page', 'copier page'],
    run: (ctx) => ctx.actions.duplicatePage(ctx.state.activePageId),
  },

  // --- Composants ---
  {
    id: 'component.create',
    label: 'Créer un composant',
    description: 'Transformer le cadre ou le groupe en composant maître réutilisable',
    group: 'Composants',
    shortcut: '⌥⌘K',
    keywords: ['create component', 'creer composant', 'master', 'reutilisable'],
    when: (ctx) =>
      ctx.state.selectedCount === 1 &&
      (ctx.state.selectedTypes.has('frame') || ctx.state.selectedTypes.has('group')),
    run: (ctx) => ctx.actions.createComponent(),
  },
  {
    id: 'component.detach',
    label: 'Détacher l\'instance',
    description: 'Détacher l\'instance sélectionnée de son composant maître',
    group: 'Composants',
    shortcut: '⌥⌘B',
    keywords: ['detach instance', 'detacher l\'instance', 'unlink', 'rompre'],
    when: (ctx) => ctx.state.selectedTypes.has('instance'),
    run: (ctx) => ctx.actions.detachInstance(),
  },

  // --- Fichier ---
  {
    id: 'file.save',
    label: 'Enregistrer le fichier',
    description: 'Enregistrer manuellement le fichier sur le disque',
    group: 'Fichier',
    shortcut: '⌘S',
    keywords: ['save', 'enregistrer', 'sauvegarder', 'garder'],
    run: (ctx) => {
      if (ctx.actions.saveFile) {
        ctx.actions.saveFile();
      }
    },
  },
  {
    id: 'file.exportSvg',
    label: 'Exporter en SVG',
    description: 'Exporter le plan de travail actuel au format .svg',
    group: 'Fichier',
    keywords: ['export svg', 'exporter svg', 'telecharger svg', 'svg'],
    run: (ctx) => ctx.actions.exportSvg(),
  },
  {
    id: 'file.exportPng1x',
    label: 'Exporter en PNG (1x)',
    description: 'Exporter le plan de travail au format PNG à taille réelle',
    group: 'Fichier',
    keywords: ['export png', 'exporter png', '1x', 'png'],
    run: (ctx) => ctx.actions.exportPng(1),
  },
  {
    id: 'file.exportPng2x',
    label: 'Exporter en PNG (2x)',
    description: 'Exporter au format PNG à double résolution (Retina)',
    group: 'Fichier',
    keywords: ['export png 2x', 'exporter png 2x', 'retina', '2x', 'png'],
    run: (ctx) => ctx.actions.exportPng(2),
  },

  // --- Aide ---
  {
    id: 'palette.toggle',
    label: 'Afficher/Masquer la palette',
    description: 'Fermer la palette de commandes',
    group: 'Aide',
    shortcut: '⌘K',
    keywords: ['palette', 'commandes', 'recherche', 'menu'],
    run: (ctx) => ctx.close(),
  },
  {
    id: 'help.shortcuts',
    label: 'Raccourcis clavier',
    description: 'Afficher la liste de tous les raccourcis clavier de Vector Studio',
    group: 'Aide',
    shortcut: '?',
    keywords: ['help', 'raccourcis', 'shortcuts', 'aide', 'clavier'],
    run: (ctx) => {
      alert(
        'Raccourcis clavier :\n' +
          '• V : Outil Sélection\n' +
          '• F : Outil Cadre (Frame)\n' +
          '• R : Outil Rectangle\n' +
          '• O : Outil Ellipse\n' +
          '• G : Outil Polygone\n' +
          '• S : Outil Étoile\n' +
          '• L : Outil Ligne\n' +
          '• P : Outil Plume\n' +
          '• T : Outil Texte\n' +
          '• H : Outil Déplacer (Pan)\n' +
          '• ⇧P : Outil Crayon\n' +
          '• ⇧L : Outil Flèche\n' +
          '• ⌘Z / ⇧⌘Z : Annuler / Rétablir\n' +
          '• ⌘D : Dupliquer la forme\n' +
          '• ⌘A : Tout Sélectionner\n' +
          '• ⌘C / ⌘X / ⌘V : Copier / Couper / Coller\n' +
          '• ⌘G / ⇧⌘G : Grouper / Dégrouper\n' +
          '• ⇧⌘L : Verrouiller\n' +
          '• ⇧⌘H : Masquer\n' +
          '• ⌥⌘K : Créer un composant\n' +
          '• ⌥⌘B : Détacher l\'instance\n' +
          '• ⌘K : Palette de commandes'
      );
      ctx.close();
    },
  },
];
