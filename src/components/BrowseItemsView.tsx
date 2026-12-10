import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ITEM_CATEGORIES } from '../data/demoData';
import { ItemReport } from '../types';
import { ItemImage } from './ItemImage';

interface BrowseItemsViewProps {
  items: ItemReport[];
  selectedItem: ItemReport | null;
  onSelectItem: (item: ItemReport | null) => void;
  onOpenClaim: (item: ItemReport) => void;
  onRunMatchForItem: (item: ItemReport) => void;
}

export const BrowseItemsView: React.FC<BrowseItemsViewProps> = ({
  items,
  selectedItem,
  onSelectItem,
  onOpenClaim,
  onRunMatchForItem,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found' | 'recovered'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'live' | 'demo'>('all');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter === 'lost' && item.reportType !== 'lost') return false;
      if (typeFilter === 'found' && item.reportType !== 'found') return false;
      if (typeFilter === 'recovered' && item.status !== 'recovered') return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (originFilter === 'live' && item.isDemo) return false;
      if (originFilter === 'demo' && !item.isDemo) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.aiPrimaryColor.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, typeFilter, categoryFilter, originFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">Browse Items</h1>
        <p className="text-sm text-slate-600">
          Explore active lost and found listings. Records labeled Sample Demo are illustrative
          fixtures alongside your live database reports.
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by item name, color, description, or location..."
              aria-label="Search lost and found items"
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Categories</option>
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as 'all' | 'live' | 'demo')}
              aria-label="Filter by data source"
              className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Records (Live + Demo)</option>
              <option value="live">Live Database Only</option>
              <option value="demo">Sample Demo Only</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'lost', 'found', 'recovered'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTypeFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap shrink-0 ${
                  typeFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Items' : tab}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {filteredItems.length} of {items.length} items
          </p>
        </div>
      </div>

      {/* Item Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">No matching items found</p>
          <p className="text-sm text-slate-600">
            Adjust your search query or clear filters to see more lost and found reports.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="h-48 overflow-hidden border-b border-slate-200">
                  <ItemImage
                    src={item.imageUrl}
                    alt={item.title}
                    category={item.category}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        item.reportType === 'lost' ? 'text-amber-700' : 'text-blue-700'
                      }`}
                    >
                      {item.reportType === 'lost' ? 'Lost' : 'Found'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.eventDate}</span>
                    {item.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">Sample Demo</span>
                      </>
                    )}
                  </div>

                  <h2 className="text-base font-semibold text-slate-900 leading-snug line-clamp-2">
                    {item.title}
                  </h2>

                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {item.description}
                  </p>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.location}</span>
                  </div>

                  {item.aiPrimaryColor && (
                    <p className="text-xs text-slate-500 truncate">
                      Visual traits: <span className="text-slate-800">{item.aiPrimaryColor}</span>
                      {item.aiBrandOrText && item.aiBrandOrText !== 'None specified'
                        ? ` · ${item.aiBrandOrText}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                {item.status === 'recovered' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Recovered
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenClaim(item)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Claim Item
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRunMatchForItem(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Match
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectItem(item)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Details
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Item Detail Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <span className="font-semibold text-blue-700 uppercase">
                  {selectedItem.reportType}
                </span>
                <span aria-hidden="true">·</span>
                <span>{selectedItem.category}</span>
                {selectedItem.isDemo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">Sample Demo Record</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectItem(null)}
                aria-label="Close item details"
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="h-64 rounded-xl overflow-hidden border border-slate-200">
                <ItemImage
                  src={selectedItem.imageUrl}
                  alt={selectedItem.title}
                  category={selectedItem.category}
                  className="w-full h-full"
                />
              </div>

              <div className="space-y-2">
                <h2 id="detail-modal-title" className="text-xl font-bold text-slate-900">
                  {selectedItem.title}
                </h2>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {selectedItem.reportType === 'lost' ? 'Lost' : 'Found'} on{' '}
                  {selectedItem.eventDate} · {selectedItem.location} · Reported by{' '}
                  {selectedItem.reporterDisplayName}
                </p>
                <p className="text-sm text-slate-700 leading-relaxed pt-1">
                  {selectedItem.description}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Extracted Visual & Structural Profile
                </p>
                <p className="text-xs text-slate-600">
                  Color: <span className="font-medium text-slate-900">{selectedItem.aiPrimaryColor || 'N/A'}</span>{' '}
                  · Brand/Markings:{' '}
                  <span className="font-medium text-slate-900">{selectedItem.aiBrandOrText || 'None'}</span>{' '}
                  · Condition:{' '}
                  <span className="font-medium text-slate-900">{selectedItem.aiCondition || 'Reported'}</span>
                </p>
                {selectedItem.aiCharacteristics.length > 0 && (
                  <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1 pt-1">
                    {selectedItem.aiCharacteristics.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedItem;
                    onSelectItem(null);
                    onRunMatchForItem(target);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Run AI Match Scan
                </button>
                {selectedItem.status !== 'recovered' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedItem;
                      onSelectItem(null);
                      onOpenClaim(target);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Start Private Ownership Claim
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
