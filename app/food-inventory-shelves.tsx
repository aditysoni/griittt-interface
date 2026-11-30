// Food Inventory shelves (after the door scene): one crate per week.
import React from 'react';
import { useAuth } from '../lib/auth';
import { FoodShelves } from '../components/FoodInventory';

export default function FoodInventoryShelvesScreen() {
  const { token } = useAuth();
  return <FoodShelves token={token} />;
}
