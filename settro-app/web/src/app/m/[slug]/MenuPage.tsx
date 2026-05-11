"use client";

import { useEffect, useMemo, useState } from "react";
import { X, ShoppingCart, Plus, Minus, MessageCircle, ChevronDown, ChevronRight } from "lucide-react";

// Types
interface ModifierOption {
  name: string;
  price_cents: number;
  // Nested modifiers - when this option has its own sub-modifiers
  // e.g., "Hummus" option in Mezze Sampler has "Dip Options" nested modifiers
  nested_modifiers?: ModifierSection[];
  has_nested_modifiers?: boolean;
}

interface ModifierSection {
  name: string;
  required: boolean;
  min_selections?: number;
  max_selections?: number | null;
  options: ModifierOption[];
}

interface MenuItem {
  name: string;
  description?: string;
  price: string;
  price_cents?: number;
  image_url?: string;
  category: string;
  out_of_stock?: boolean;
  modifiers?: ModifierSection[];
}

interface Category {
  name: string;
  items: MenuItem[];
}

interface CartItem {
  id: string;
  item: MenuItem;
  quantity: number;
  selectedModifiers: Record<string, string[]>; // sectionName -> selected option names
  // Nested modifiers use key format: "ParentOption::NestedSectionName" -> selected option names
  // e.g., "Hummus::Dip Options" -> ["Traditional Hummus"]
}

interface MenuPageProps {
  restaurant: {
    name: string;
    logo_url?: string | null;
    ordering_url?: string | null;
    website_slug?: string | null;
    phone_number?: string | null;
  };
  menuData: {
    categories: Category[];
    total_items: number;
    total_categories?: number;
  };
}

function getSelectionRules(section: ModifierSection) {
  const minRaw = Number(section?.min_selections ?? 0);
  const maxRaw = Number(section?.max_selections ?? 0);
  const min = Number.isFinite(minRaw) ? Math.max(0, Math.trunc(minRaw)) : 0;
  const maxParsed = Number.isFinite(maxRaw) ? Math.trunc(maxRaw) : 0;
  const max = maxParsed > 0 ? maxParsed : null;
  const boundedMin = max != null ? Math.min(min, max) : min;
  const required = Boolean(section?.required) || boundedMin > 0;
  const isExclusive = max === 1;
  return { min: boundedMin, max, required, isExclusive };
}

function getSelectionBadgeText(rules: { min: number; max: number | null; required: boolean }) {
  if (rules.required) {
    if (rules.max != null) return `Required • Min ${rules.min}, Max ${rules.max}`;
    return `Required • Min ${rules.min}`;
  }
  if (rules.max != null) return `Optional • Max ${rules.max}`;
  return "Optional";
}

export default function MenuPage({
  restaurant,
  menuData,
}: MenuPageProps) {
  const isItemUnavailable = (item: MenuItem): boolean => {
    return Boolean(item?.out_of_stock);
  };
  const categoryNames = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const cat of menuData.categories) {
      const name = String(cat?.name ?? "").trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
    return out;
  }, [menuData.categories]);

  const [activeCategory, setActiveCategory] = useState(() => categoryNames[0] || "");
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<Record<string, string[]>>({});
  const [expandedOptions, setExpandedOptions] = useState<Set<string>>(new Set()); // Track which options with nested modifiers are expanded
  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());

  // Keep the active category valid if the menu data changes (e.g., after a re-sync).
  useEffect(() => {
    if (!activeCategory || !categoryNames.includes(activeCategory)) {
      setActiveCategory(categoryNames[0] || "");
    }
  }, [activeCategory, categoryNames]);

  // Some provider exports can render sections in a way that can cause scrapers to accidentally
  // include items from later sections in earlier ones. To make the hosted menu resilient,
  // derive the visible items from the item's own `category` field rather than trusting
  // the `category.items` arrays.
  const activeCategoryItems = useMemo(() => {
    const normalizedActive = String(activeCategory ?? "").trim();
    if (!normalizedActive) return [];

    const items: MenuItem[] = [];
    const seen = new Set<string>();

    for (const cat of menuData.categories) {
      for (const item of cat.items) {
        const itemCategory = String(item.category ?? "").trim();
        if (itemCategory !== normalizedActive) continue;

        // Best-effort de-dupe.
        const dedupeKey = `${item.name}::${item.price_cents ?? ""}::${item.price ?? ""}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        items.push(item);
      }
    }

    return items;
  }, [activeCategory, menuData.categories]);

  // Calculate item price with modifiers (including nested modifiers)
  const calculateItemTotal = (item: MenuItem, modifiers: Record<string, string[]>) => {
    let total = item.price_cents || 0;
    if (item.modifiers) {
      item.modifiers.forEach(section => {
        const selected = modifiers[section.name] || [];
        selected.forEach(optName => {
          const opt = section.options.find(o => o.name === optName);
          if (opt) {
            total += opt.price_cents;
            // Add prices from nested modifiers
            if (opt.nested_modifiers) {
              opt.nested_modifiers.forEach(nestedSection => {
                const nestedKey = `${optName}::${nestedSection.name}`;
                const nestedSelected = modifiers[nestedKey] || [];
                nestedSelected.forEach(nestedOptName => {
                  const nestedOpt = nestedSection.options.find(o => o.name === nestedOptName);
                  if (nestedOpt) total += nestedOpt.price_cents;
                });
              });
            }
          }
        });
      });
    }
    return total;
  };

  // Cart total
  const cartTotal = useMemo(() => {
    return cart.reduce((sum, cartItem) => {
      return sum + calculateItemTotal(cartItem.item, cartItem.selectedModifiers) * cartItem.quantity;
    }, 0);
  }, [cart]);

  // Handle modifier toggle
  // isExclusive: true when max_selections === 1 (radio behavior - only one option allowed)
  // parentOptionName: if provided, this is a nested modifier toggle
  const toggleModifier = (
    sectionName: string,
    optionName: string,
    isExclusive: boolean,
    minSelections: number,
    maxSelections: number | null,
    option?: ModifierOption // The option object, needed to check for nested modifiers
  ) => {
    setSelectedModifiers(prev => {
      const current = prev[sectionName] || [];
      if (current.includes(optionName)) {
        // Deselect - only if not required, or if required but has other selections
        if (current.length > minSelections) {
          const newModifiers = { ...prev, [sectionName]: current.filter(n => n !== optionName) };
          // If this option has nested modifiers, clear them when deselected
          if (option?.nested_modifiers) {
            option.nested_modifiers.forEach(nestedSection => {
              const nestedKey = `${optionName}::${nestedSection.name}`;
              delete newModifiers[nestedKey];
            });
            // Also collapse the option
            setExpandedOptions(exp => {
              const newExp = new Set(exp);
              newExp.delete(optionName);
              return newExp;
            });
          }
          return newModifiers;
        }
        return prev;
      } else {
        // Select
        let newModifiers: Record<string, string[]>;
        if (isExclusive) {
          // Exclusive sections (max_selections === 1): radio behavior, replace any existing selection
          // Clear nested modifiers for the previously selected option
          const previouslySelected = current[0];
          newModifiers = { ...prev, [sectionName]: [optionName] };
          if (previouslySelected && previouslySelected !== optionName) {
            // Find the previously selected option to clear its nested modifiers
            const section = selectedItem?.modifiers?.find(s => s.name === sectionName);
            const prevOption = section?.options.find(o => o.name === previouslySelected);
            if (prevOption?.nested_modifiers) {
              prevOption.nested_modifiers.forEach(nestedSection => {
                const nestedKey = `${previouslySelected}::${nestedSection.name}`;
                delete newModifiers[nestedKey];
              });
            }
            // Collapse the previously selected option
            setExpandedOptions(exp => {
              const newExp = new Set(exp);
              newExp.delete(previouslySelected);
              return newExp;
            });
          }
        } else {
          // Multi-select: checkbox behavior, add to selections
          if (maxSelections != null && current.length >= maxSelections) {
            return prev;
          }
          newModifiers = { ...prev, [sectionName]: [...current, optionName] };
        }
        // Auto-expand if this option has nested modifiers
        if (option?.has_nested_modifiers && option?.nested_modifiers?.length) {
          setExpandedOptions(exp => new Set(exp).add(optionName));
        }
        return newModifiers;
      }
    });
  };

  // Handle nested modifier toggle (for options within a parent option's nested sections)
  const toggleNestedModifier = (
    parentOptionName: string,
    nestedSectionName: string,
    optionName: string,
    isExclusive: boolean,
    minSelections: number,
    maxSelections: number | null
  ) => {
    const nestedKey = `${parentOptionName}::${nestedSectionName}`;
    setSelectedModifiers(prev => {
      const current = prev[nestedKey] || [];
      if (current.includes(optionName)) {
        // Deselect
        if (current.length > minSelections) {
          return { ...prev, [nestedKey]: current.filter(n => n !== optionName) };
        }
        return prev;
      } else {
        // Select
        if (isExclusive) {
          return { ...prev, [nestedKey]: [optionName] };
        } else {
          if (maxSelections != null && current.length >= maxSelections) {
            return prev;
          }
          return { ...prev, [nestedKey]: [...current, optionName] };
        }
      }
    });
  };

  // Add to cart
  const addToCart = () => {
    if (!selectedItem) return;
    if (isItemUnavailable(selectedItem)) return;

    // Check required modifiers
    const hasRequiredModifiers = selectedItem.modifiers?.every(section => {
      const { min } = getSelectionRules(section);
      return (selectedModifiers[section.name] || []).length >= min;
    }) ?? true;

    if (!hasRequiredModifiers) {
      alert("Please select all required options");
      return;
    }

    const cartItem: CartItem = {
      id: `${selectedItem.name}-${Date.now()}`,
      item: selectedItem,
      quantity: 1,
      selectedModifiers: { ...selectedModifiers },
    };

    setCart(prev => [...prev, cartItem]);
    setSelectedItem(null);
    setSelectedModifiers({});
    setExpandedOptions(new Set());
  };

  // Update cart item quantity
  const updateQuantity = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const newQty = item.quantity + delta;
        return newQty > 0 ? { ...item, quantity: newQty } : item;
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  // Remove from cart
  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  // Format price
  const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

  // Generate order text for SMS (simplified - just items, quantities, and modifiers)
  const generateOrderText = () => {
    const lines: string[] = [];

    cart.forEach((cartItem) => {
      // Item name with quantity
      lines.push(`${cartItem.quantity}x ${cartItem.item.name}`);

      // First pass: collect nested modifiers by parent option
      const nestedByParent: Record<string, string[]> = {};
      Object.entries(cartItem.selectedModifiers).forEach(([key, options]) => {
        if (options.length > 0 && key.includes("::")) {
          // This is a nested modifier key: "ParentOption::NestedSection"
          const [parentOption] = key.split("::");
          if (!nestedByParent[parentOption]) {
            nestedByParent[parentOption] = [];
          }
          nestedByParent[parentOption].push(...options);
        }
      });

      // Second pass: build modifier lines with nested options included
      const modifierLines: string[] = [];
      Object.entries(cartItem.selectedModifiers).forEach(([key, options]) => {
        if (options.length > 0 && !key.includes("::")) {
          // Regular modifier section
          options.forEach(opt => {
            const nestedOpts = nestedByParent[opt];
            if (nestedOpts && nestedOpts.length > 0) {
              modifierLines.push(`${opt} (${nestedOpts.join(", ")})`);
            } else {
              modifierLines.push(opt);
            }
          });
        }
      });

      if (modifierLines.length > 0) {
        lines.push(`  - ${modifierLines.join(", ")}`);
      }
    });

    return lines.join("\n");
  };

  // Generate SMS link
  const smsLink = useMemo(() => {
    if (!restaurant.phone_number || cart.length === 0) return null;
    const body = encodeURIComponent(generateOrderText());
    // Clean phone number (remove non-digits except +)
    const phone = restaurant.phone_number.replace(/[^\d+]/g, "");
    return `sms:${phone}?body=${body}`;
  }, [cart, restaurant.phone_number]);

  const handleImageError = (itemKey: string) => {
    setImageErrors(prev => new Set(prev).add(itemKey));
  };

  // Close item modal and reset state
  const closeItemModal = () => {
    setSelectedItem(null);
    setSelectedModifiers({});
    setExpandedOptions(new Set());
  };

  const selectedItemUnavailable = selectedItem ? isItemUnavailable(selectedItem) : false;

  return (
    <div className="min-h-screen bg-white font-sans">
      {/* Header */}
      <header className="sticky top-0 bg-white border-b border-gray-200 z-10 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {restaurant.logo_url && (
                <img src={restaurant.logo_url} alt="" className="w-10 h-10 rounded-lg object-cover" />
              )}
              <h1 className="text-xl font-bold text-gray-900">{restaurant.name}</h1>
            </div>

            {/* Cart button */}
            <button
              onClick={() => setShowCart(true)}
              className="relative p-2 rounded-full bg-purple-100 text-purple-600 hover:bg-purple-200 transition-colors"
            >
              <ShoppingCart className="w-6 h-6" />
              {cart.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-purple-600 text-white text-xs rounded-full flex items-center justify-center">
                  {cart.reduce((sum, i) => sum + i.quantity, 0)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="max-w-4xl mx-auto px-4">
          <div className="flex gap-2 pb-3 overflow-x-auto scrollbar-hide">
            {categoryNames.map((catName) => (
              <button
                key={catName}
                onClick={() => {
                  setActiveCategory(catName);
                  // Ensure the user sees the start of the newly selected section.
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors
                  ${activeCategory === catName
                    ? "bg-purple-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
              >
                {catName}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Menu Items */}
      <main className="max-w-4xl mx-auto px-4 py-6 pb-24">
        {activeCategory && (
          <div>
            <h2 className="text-xl font-semibold text-gray-900 mb-4">{activeCategory}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {activeCategoryItems.map((item, idx) => {
                const itemKey = `${activeCategory}-${item.name}-${item.price_cents ?? item.price ?? ""}-${idx}`;
                const hasValidImage = item.image_url && !imageErrors.has(itemKey);
                const isUnavailable = isItemUnavailable(item);

                return (
                  <button
                    key={itemKey}
                    disabled={isUnavailable}
                    onClick={() => {
                      if (isUnavailable) return;
                      setSelectedItem(item);
                      setSelectedModifiers({});
                    }}
                    className={`flex gap-4 p-4 bg-gray-50 rounded-xl transition-colors text-left w-full ${
                      isUnavailable
                        ? "opacity-60 grayscale cursor-not-allowed"
                        : "hover:bg-gray-100"
                    }`}
                  >
                    {hasValidImage && (
                      <div className="w-24 h-24 rounded-lg overflow-hidden flex-shrink-0 bg-gray-200">
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          onError={() => handleImageError(itemKey)}
                        />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-semibold text-gray-900">{item.name}</h3>
                        {isUnavailable && (
                          <span className="flex-shrink-0 text-[11px] font-semibold text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full">
                            Out of Stock
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-sm text-gray-600 line-clamp-2 mt-1">{item.description}</p>
                      )}
                      {item.price && (
                        <p className="text-purple-600 font-semibold mt-2">{item.price}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty state */}
        {categoryNames.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">No menu items available</p>
          </div>
        )}
      </main>

      {/* Settro Footer */}
      <footer className="py-4 text-center">
        <p className="text-xs text-gray-400">
          Powered by <span className="text-purple-600 font-medium">Settro</span>
        </p>
      </footer>

      {/* Item Detail Modal with Modifiers */}
      {selectedItem && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-end md:items-center justify-center"
          onClick={closeItemModal}
        >
          <div
            className="bg-white w-full max-w-lg md:rounded-2xl rounded-t-2xl max-h-[90vh] overflow-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Image */}
            {selectedItem.image_url && !imageErrors.has(selectedItem.name) && (
              <div className="relative w-full h-48 bg-gray-200">
                <img
                  src={selectedItem.image_url}
                  alt={selectedItem.name}
                  className="w-full h-full object-cover"
                  onError={() => handleImageError(selectedItem.name)}
                />
                <button
                  onClick={closeItemModal}
                  className="absolute top-3 right-3 p-2 bg-white/90 rounded-full hover:bg-white transition-colors"
                >
                  <X className="w-5 h-5 text-gray-700" />
                </button>
              </div>
            )}

            <div className="p-6">
              {(!selectedItem.image_url || imageErrors.has(selectedItem.name)) && (
                <button
                  onClick={closeItemModal}
                  className="absolute top-4 right-4 p-2 bg-gray-100 rounded-full hover:bg-gray-200 transition-colors"
                >
                  <X className="w-5 h-5 text-gray-700" />
                </button>
              )}

              <h2 className="text-2xl font-bold text-gray-900 pr-10">{selectedItem.name}</h2>
              {selectedItem.price && (
                <p className="text-xl text-purple-600 font-semibold mt-2">{selectedItem.price}</p>
              )}
              {selectedItem.description && (
                <p className="text-gray-600 mt-4">{selectedItem.description}</p>
              )}

              {/* Modifier Sections */}
              {selectedItem.modifiers && selectedItem.modifiers.length > 0 && (
                <div className="mt-6 space-y-6">
                  {selectedItem.modifiers.map(section => {
                    const sectionRules = getSelectionRules(section);
                    const isExclusive = sectionRules.isExclusive;
                    const badgeText = getSelectionBadgeText(sectionRules);

                    return (
                      <div key={section.name}>
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="font-semibold text-gray-900">{section.name}</h3>
                          <span className={`text-xs px-2 py-1 rounded-full ${
                            sectionRules.required
                              ? "bg-red-100 text-red-700"
                              : "bg-gray-100 text-gray-600"
                          }`}>
                            {badgeText}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {section.options.map(opt => {
                            const isSelected = (selectedModifiers[section.name] || []).includes(opt.name);
                            const hasNested = opt.has_nested_modifiers && opt.nested_modifiers && opt.nested_modifiers.length > 0;
                            const isExpanded = isSelected && hasNested && expandedOptions.has(opt.name);

                            return (
                              <div key={opt.name}>
                                <button
                                  onClick={() => toggleModifier(section.name, opt.name, isExclusive, sectionRules.min, sectionRules.max, opt)}
                                  className={`w-full flex items-center justify-between p-3 rounded-lg border transition-colors ${
                                    isSelected
                                      ? "border-purple-600 bg-purple-50"
                                      : "border-gray-200 hover:border-gray-300"
                                  }`}
                                >
                                  <div className="flex items-center gap-3">
                                    {/* Radio/Checkbox indicator */}
                                    <div className={`w-5 h-5 border-2 flex items-center justify-center ${
                                      isExclusive ? "rounded-full" : "rounded"
                                    } ${
                                      isSelected
                                        ? "border-purple-600 bg-purple-600"
                                        : "border-gray-300"
                                    }`}>
                                      {isSelected && (
                                        isExclusive ? (
                                          <div className="w-2 h-2 rounded-full bg-white" />
                                        ) : (
                                          <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                          </svg>
                                        )
                                      )}
                                    </div>
                                    <span className="text-gray-900">{opt.name}</span>
                                    {/* Nested modifier indicator */}
                                    {hasNested && (
                                      <span className="text-purple-500">
                                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                      </span>
                                    )}
                                  </div>
                                  {opt.price_cents > 0 && (
                                    <span className="text-sm text-gray-600">
                                      +{formatPrice(opt.price_cents)}
                                    </span>
                                  )}
                                </button>

                                {/* Nested Modifiers - shown when option is selected */}
                                {isExpanded && opt.nested_modifiers && (
                                  <div className="ml-8 mt-2 pl-4 border-l-2 border-purple-200 space-y-4">
                                    {opt.nested_modifiers.map(nestedSection => {
                                      const nestedRules = getSelectionRules(nestedSection);
                                      const nestedIsExclusive = nestedRules.isExclusive;
                                      const nestedBadgeText = getSelectionBadgeText(nestedRules);

                                      return (
                                        <div key={nestedSection.name} className="space-y-2">
                                          <div className="flex items-center justify-between">
                                            <h4 className="text-sm font-medium text-gray-700">{nestedSection.name}</h4>
                                            <span className={`text-xs px-2 py-0.5 rounded-full ${
                                              nestedRules.required
                                                ? "bg-red-100 text-red-700"
                                                : "bg-gray-100 text-gray-500"
                                            }`}>
                                              {nestedBadgeText}
                                            </span>
                                          </div>
                                          <div className="space-y-1">
                                            {nestedSection.options.map(nestedOpt => {
                                              const nestedKey = `${opt.name}::${nestedSection.name}`;
                                              const nestedIsSelected = (selectedModifiers[nestedKey] || []).includes(nestedOpt.name);

                                              return (
                                                <button
                                                  key={nestedOpt.name}
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleNestedModifier(
                                                      opt.name,
                                                      nestedSection.name,
                                                      nestedOpt.name,
                                                      nestedIsExclusive,
                                                      nestedRules.min,
                                                      nestedRules.max,
                                                    );
                                                  }}
                                                  className={`w-full flex items-center justify-between p-2 rounded-md border text-sm transition-colors ${
                                                    nestedIsSelected
                                                      ? "border-purple-500 bg-purple-50"
                                                      : "border-gray-200 hover:border-gray-300"
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2">
                                                    <div className={`w-4 h-4 border-2 flex items-center justify-center ${
                                                      nestedIsExclusive ? "rounded-full" : "rounded"
                                                    } ${
                                                      nestedIsSelected
                                                        ? "border-purple-500 bg-purple-500"
                                                        : "border-gray-300"
                                                    }`}>
                                                      {nestedIsSelected && (
                                                        nestedIsExclusive ? (
                                                          <div className="w-1.5 h-1.5 rounded-full bg-white" />
                                                        ) : (
                                                          <svg className="w-2.5 h-2.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                                                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                          </svg>
                                                        )
                                                      )}
                                                    </div>
                                                    <span className="text-gray-800">{nestedOpt.name}</span>
                                                  </div>
                                                  {nestedOpt.price_cents > 0 && (
                                                    <span className="text-xs text-gray-500">
                                                      +{formatPrice(nestedOpt.price_cents)}
                                                    </span>
                                                  )}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add to Order Button */}
              <button
                onClick={addToCart}
                disabled={selectedItemUnavailable}
                className={`w-full mt-6 py-4 text-white font-semibold rounded-xl transition-colors ${
                  selectedItemUnavailable
                    ? "bg-gray-400 cursor-not-allowed"
                    : "bg-purple-600 hover:bg-purple-700"
                }`}
              >
                {selectedItemUnavailable
                  ? "Out of Stock"
                  : `Add to Order - ${formatPrice(calculateItemTotal(selectedItem, selectedModifiers))}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Slide-over */}
      {showCart && (
        <div className="fixed inset-0 bg-black/50 z-50" onClick={() => setShowCart(false)}>
          <div
            className="absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex flex-col h-full">
              {/* Cart Header */}
              <div className="flex items-center justify-between p-4 border-b">
                <h2 className="text-xl font-bold text-gray-900">Your Order</h2>
                <button
                  onClick={() => setShowCart(false)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Cart Items */}
              <div className="flex-1 overflow-auto p-4">
                {cart.length === 0 ? (
                  <p className="text-gray-500 text-center py-8">Your cart is empty</p>
                ) : (
                  <div className="space-y-4">
                    {cart.map(cartItem => {
                      // Group nested modifiers with their parent for display
                      const nestedByParent: Record<string, string[]> = {};
                      Object.entries(cartItem.selectedModifiers).forEach(([key, opts]) => {
                        if (opts.length > 0 && key.includes("::")) {
                          const [parentOption] = key.split("::");
                          if (!nestedByParent[parentOption]) {
                            nestedByParent[parentOption] = [];
                          }
                          nestedByParent[parentOption].push(...opts);
                        }
                      });

                      return (
                        <div key={cartItem.id} className="bg-gray-50 rounded-xl p-4">
                          <div className="flex justify-between items-start">
                            <div className="flex-1">
                              <h3 className="font-semibold text-gray-900">{cartItem.item.name}</h3>
                              {Object.entries(cartItem.selectedModifiers).map(([section, opts]) => {
                                // Skip nested modifier keys (handled inline with parent)
                                if (section.includes("::") || opts.length === 0) return null;

                                return (
                                  <div key={section} className="text-sm text-gray-600 mt-1">
                                    <span className="font-medium">{section}:</span>{" "}
                                    {opts.map((opt, i) => {
                                      const nestedOpts = nestedByParent[opt];
                                      return (
                                        <span key={opt}>
                                          {i > 0 && ", "}
                                          {opt}
                                          {nestedOpts && nestedOpts.length > 0 && (
                                            <span className="text-purple-600"> ({nestedOpts.join(", ")})</span>
                                          )}
                                        </span>
                                      );
                                    })}
                                  </div>
                                );
                              })}
                            </div>
                            <button
                              onClick={() => removeFromCart(cartItem.id)}
                              className="text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between mt-3">
                            <div className="flex items-center gap-3">
                              <button
                                onClick={() => updateQuantity(cartItem.id, -1)}
                                className="p-1 rounded-full bg-gray-200 hover:bg-gray-300 transition-colors"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="font-medium text-gray-900">{cartItem.quantity}</span>
                              <button
                                onClick={() => updateQuantity(cartItem.id, 1)}
                                className="p-1 rounded-full bg-gray-200 hover:bg-gray-300 transition-colors"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                            <span className="font-semibold text-purple-600">
                              {formatPrice(calculateItemTotal(cartItem.item, cartItem.selectedModifiers) * cartItem.quantity)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cart Footer */}
              {cart.length > 0 && (
                <div className="p-4 border-t">
                  <div className="flex justify-between mb-4">
                    <span className="text-lg font-semibold text-gray-900">Total</span>
                    <span className="text-lg font-bold text-purple-600">{formatPrice(cartTotal)}</span>
                  </div>
                  {smsLink ? (
                    <a
                      href={smsLink}
                      className="flex items-center justify-center gap-2 w-full py-4 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition-colors"
                    >
                      <MessageCircle className="w-5 h-5" />
                      Send Order via Text
                    </a>
                  ) : (
                    <p className="text-center text-gray-500 text-sm">
                      Text ordering not available
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hide scrollbar CSS */}
      <style jsx global>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
}
