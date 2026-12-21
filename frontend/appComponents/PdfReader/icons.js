const Icon = ({ children }) =>
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>;

const icons = {
  back:     <Icon><path d="M15 5l-7 7 7 7"/></Icon>,
  forward:  <Icon><path d="M9 5l7 7-7 7"/></Icon>,
  search:   <Icon><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/></Icon>,
  more:     <Icon><circle cx="12" cy="5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/></Icon>,
  bookmark: <Icon><path d="M7 3h10v18l-5-4-5 4z"/></Icon>,
  undo:     <Icon><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></Icon>,
  redo:     <Icon><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></Icon>,
  flashcards: <Icon><rect x="3" y="7" width="14" height="12" rx="2"/><path d="M7 4h12a2 2 0 0 1 2 2v10"/></Icon>,
  trash:    <Icon><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 12.2a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8L18 7"/><path d="M10 11v6"/><path d="M14 11v6"/></Icon>,
};

export default icons;
