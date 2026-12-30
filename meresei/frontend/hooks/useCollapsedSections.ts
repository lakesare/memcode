import { useState } from 'react';

const key = 'mereseiCollapsedSections';

const read = (): string[] => {
  try {
    const names = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(names) ? names : [];
  } catch {
    return [];
  }
};

const useCollapsedSections = () => {
  const [collapsed, setCollapsed] = useState<string[]>(read);

  const sectionProps = (name: string) => ({
    className: name,
    expanded:  !collapsed.includes(name),
    onChange:  (_event: React.SyntheticEvent, ifExpanded: boolean) => {
      const newCollapsed = ifExpanded ? collapsed.filter((other) => other !== name) : [...collapsed, name];
      setCollapsed(newCollapsed);
      try { localStorage.setItem(key, JSON.stringify(newCollapsed)); } catch {}
    }
  });

  return sectionProps;
};

export default useCollapsedSections;
