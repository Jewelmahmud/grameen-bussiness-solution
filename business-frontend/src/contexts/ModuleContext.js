import React, { createContext, useState, useContext, useEffect } from 'react';
import { useAuth } from './AuthContext';
import axios from 'axios';
import { getApiBaseUrl } from '../config/api';
import { MODULES, ALL_MODULE_IDS } from '../config/modules';

const defaultAllModules = ALL_MODULE_IDS || Object.values(MODULES).map(m => m.id);

const ModuleContext = createContext(null);

export const ModuleProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [enabledModules, setEnabledModules] = useState(defaultAllModules); // All modules enabled by default
  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState(null);
  const [error, setError] = useState(null);

  // Fetch enabled modules for the tenant/user
  useEffect(() => {
    if (isAuthenticated && user) {
      fetchEnabledModules();
    } else {
      setEnabledModules(defaultAllModules); // All modules enabled by default
      setLoading(false);
    }
  }, [isAuthenticated, user]);

  const fetchEnabledModules = async () => {
    try {
      setLoading(true);
      setError(null);
      const apiBaseUrl = getApiBaseUrl();
      const accessToken = localStorage.getItem('accessToken');
      
      // Try to fetch from API
      try {
        const response = await axios.get(`${apiBaseUrl}/modules/enabled`, {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });
        
        if (response.data.success) {
          const modules = response.data.modules || [];
          // Always include inventory (core module)
          const allModules = modules.includes('inventory') 
            ? modules 
            : ['inventory', ...modules];
          setEnabledModules(allModules);
          setSubscription(response.data.subscription || null);
        }
      } catch (apiError) {
        // If API fails, use localStorage as fallback
        console.warn('Module API not available, using localStorage:', apiError);
        const storedModules = localStorage.getItem('enabledModules');
        if (storedModules) {
          try {
            const modules = JSON.parse(storedModules);
            setEnabledModules(modules.includes('inventory') ? modules : ['inventory', ...modules]);
          } catch (e) {
            setEnabledModules(defaultAllModules);
          }
        } else {
          setEnabledModules(defaultAllModules);
        }
      }
    } catch (error) {
      console.error('Error fetching modules:', error);
      setError(error.message);
      // Fallback to default modules if API fails
      setEnabledModules(['inventory']);
    } finally {
      setLoading(false);
    }
  };

  // One place that records a changed module list: the list, the subscription's allowed list
  // (isModuleEnabled reads it first) and the offline copy.
  const applyModules = (list) => {
    setEnabledModules(list);
    setSubscription((s) => (s && Array.isArray(s.allowedModules) ? { ...s, allowedModules: list } : s));
    localStorage.setItem('enabledModules', JSON.stringify(list));
  };

  // A refusal from the server (409 needs another module, 400 core, 403 no permission) must not be
  // papered over by the offline fallback: show its message and leave the state alone.
  const serverRefusal = (apiError) => {
    if (!apiError || !apiError.response) return null;
    return new Error(apiError.response.data?.message || 'মডিউল পরিবর্তন করা যায়নি');
  };

  // Check if a module is enabled (all modules enabled by default, subscription systematically overrides later)
  const isModuleEnabled = (moduleId) => {
    if (!moduleId) return true;
    if (subscription && Array.isArray(subscription.allowedModules)) {
      return subscription.allowedModules.includes(moduleId);
    }
    return enabledModules.includes(moduleId) || defaultAllModules.includes(moduleId);
  };

  // Check if user can enable a module (has subscription/permission)
  const canEnableModule = (moduleId) => {
    const module = Object.values(MODULES).find(m => m.id === moduleId);
    if (!module) return false;
    
    // Check dependencies
    if (module.dependencies && module.dependencies.length > 0) {
      const allDependenciesMet = module.dependencies.every(dep => enabledModules.includes(dep));
      if (!allDependenciesMet) return false;
    }
    
    // Core modules are always enabled
    if (module.required) return false;
    
    // In a real implementation, check subscription limits here
    return true;
  };

  // Enable a module
  const enableModule = async (moduleId) => {
    try {
      const module = Object.values(MODULES).find(m => m.id === moduleId);
      if (!module) {
        throw new Error('Module not found');
      }

      // Check dependencies
      if (module.dependencies && module.dependencies.length > 0) {
        const missingDeps = module.dependencies.filter(dep => !enabledModules.includes(dep));
        if (missingDeps.length > 0) {
          throw new Error(`Please enable dependencies first: ${missingDeps.join(', ')}`);
        }
      }

      const apiBaseUrl = getApiBaseUrl();
      const accessToken = localStorage.getItem('accessToken');
      
      // Try API first
      try {
        const response = await axios.post(
          `${apiBaseUrl}/modules/enable`,
          { moduleId },
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        
        if (response.data.success) {
          applyModules(enabledModules.includes(moduleId) ? enabledModules : [...enabledModules, moduleId]);
          return true;
        }
      } catch (apiError) {
        const refusal = serverRefusal(apiError);
        if (refusal) throw refusal;
        // Fallback to localStorage if API not available
        console.warn('Module API not available, using localStorage:', apiError);
        if (!enabledModules.includes(moduleId)) {
          applyModules([...enabledModules, moduleId]);
          return true;
        }
      }
      
      return true;
    } catch (error) {
      console.error('Error enabling module:', error);
      setError(error.message);
      throw error;
    }
  };

  // Disable a module
  const disableModule = async (moduleId) => {
    try {
      const module = Object.values(MODULES).find(m => m.id === moduleId);
      if (!module) {
        throw new Error('Module not found');
      }

      // Prevent disabling core/required modules
      if (module.required || moduleId === 'inventory') {
        throw new Error('Cannot disable core module');
      }

      // Check if other modules depend on this one
      const dependentModules = Object.values(MODULES).filter(m => 
        m.dependencies && m.dependencies.includes(moduleId) && enabledModules.includes(m.id)
      );
      
      if (dependentModules.length > 0) {
        throw new Error(`Cannot disable module. The following modules depend on it: ${dependentModules.map(m => m.nameBn).join(', ')}`);
      }

      const apiBaseUrl = getApiBaseUrl();
      const accessToken = localStorage.getItem('accessToken');
      
      // Try API first
      try {
        const response = await axios.post(
          `${apiBaseUrl}/modules/disable`,
          { moduleId },
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        
        if (response.data.success) {
          applyModules(enabledModules.filter(id => id !== moduleId));
          return true;
        }
      } catch (apiError) {
        const refusal = serverRefusal(apiError);
        if (refusal) throw refusal;
        // Fallback to localStorage if API not available
        console.warn('Module API not available, using localStorage:', apiError);
        applyModules(enabledModules.filter(id => id !== moduleId));
        return true;
      }
      
      return true;
    } catch (error) {
      console.error('Error disabling module:', error);
      setError(error.message);
      throw error;
    }
  };

  // Get enabled module details
  const getEnabledModuleDetails = () => {
    return enabledModules.map(id => Object.values(MODULES).find(m => m.id === id)).filter(Boolean);
  };

  const value = {
    enabledModules,
    subscription,
    loading,
    error,
    isModuleEnabled,
    canEnableModule,
    enableModule,
    disableModule,
    refreshModules: fetchEnabledModules,
    getEnabledModuleDetails
  };

  return (
    <ModuleContext.Provider value={value}>
      {children}
    </ModuleContext.Provider>
  );
};

export const useModules = () => {
  const context = useContext(ModuleContext);
  if (!context) {
    throw new Error('useModules must be used within ModuleProvider');
  }
  return context;
};

/** Safe read for components that may render in isolated tests without ModuleProvider. */
export const useOptionalModules = () => useContext(ModuleContext);

