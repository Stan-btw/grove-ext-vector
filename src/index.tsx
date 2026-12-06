import React from 'react';
import { defineExtension } from '@grove/sdk';
import { VectorApp } from './vector/VectorApp';

export default defineExtension({
  id: 'vector',
  DashboardView: () => <VectorApp />,
  windows: {
    vector: () => <VectorApp />,
  },
});
