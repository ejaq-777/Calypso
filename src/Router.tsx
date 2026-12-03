import { useEffect, useState } from 'react';
import App from './App.tsx';
import Warnings from './Warnings.tsx';
import Navigation from './Navigation.tsx';
import { type PageProps, type ImageRecord } from './types';

export default function Router() {
  const [currentView, setCurrentView] = useState('App');
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [selectedImage, setSelectedImage] = useState<ImageRecord | null>(null);
  const [customFields, setCustomFields] = useState<string[]>([]);

  useEffect(() => {
    fetch(`/api/settings/warnings`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.customFields)) {
          setCustomFields(data.customFields);
        }
      })
      .catch((err) => console.error('Failed to load custom warning fields:', err));
  }, []);

  const sharedProps: PageProps = {
    setCurrentView,
    warningsOnly,
    setWarningsOnly,
    selectedImage,
    setSelectedImage,
    customFields,
    setCustomFields,
  };

  switch (currentView) {
    case 'warnings':
      return <Warnings {...sharedProps} />;
    case 'navigation':
      return <Navigation {...sharedProps} />;
    case 'app':
    default:
      return <App {...sharedProps} />;
  }
}