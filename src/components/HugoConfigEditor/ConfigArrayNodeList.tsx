import React, { useMemo, useState } from 'react';
import {
  Button,
  Col,
  Flex,
  Input,
  InputNumber,
  Popover,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  DownOutlined,
  HolderOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  RightOutlined
} from '@ant-design/icons';
import {
  ResolvedHugoProperty,
  getStarterValueForSchema
} from '../../services/hugoConfigSchema';

const { Text } = Typography;

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function getNodeTitle(item: Record<string, any>, idx: number): { primary: string; secondary?: string } {
  const titleKeys = ['name', 'title', 'identifier', 'label', 'source', 'key', 'id'];
  let primary = '';
  for (const k of titleKeys) {
    if (typeof item[k] === 'string' && item[k].trim()) {
      primary = item[k].trim();
      break;
    }
  }
  if (!primary) {
    primary = `Item ${idx + 1}`;
  }

  let secondary: string | undefined;
  if (typeof item.url === 'string' && item.url.trim()) {
    secondary = item.url.trim();
  } else if (typeof item.pageRef === 'string' && item.pageRef.trim()) {
    secondary = item.pageRef.trim();
  } else if (typeof item.target === 'string' && item.target.trim() && item.target.trim() !== primary) {
    secondary = `→ ${item.target.trim()}`;
  } else if (typeof item.weight === 'number') {
    secondary = `weight ${item.weight}`;
  }
  return { primary, secondary };
}

function getEmptyStarterFromSibling(val: any): any {
  if (typeof val === 'boolean') return false;
  if (typeof val === 'number') return 0;
  if (Array.isArray(val)) return [];
  if (isPlainObject(val)) return {};
  return '';
}

function getParentRefValue(item: Record<string, any>): string {
  if (typeof item.identifier === 'string' && item.identifier.trim()) {
    return item.identifier.trim();
  }
  if (typeof item.name === 'string' && item.name.trim()) {
    return item.name.trim();
  }
  return '';
}

interface HierarchyNode {
  origIdx: number;
  item: Record<string, any>;
  parentIdx: number | null;
  children: HierarchyNode[];
}

function buildHierarchy(items: any[]): { roots: HierarchyNode[]; parentByIdx: Map<number, number | null> } {
  const objects = items.map((it) => (isPlainObject(it) ? it : { value: it }));
  const byIdentifier = new Map<string, number>();
  const byName = new Map<string, number>();

  objects.forEach((obj, idx) => {
    if (typeof obj.identifier === 'string' && obj.identifier.trim()) {
      const key = obj.identifier.trim().toLowerCase();
      if (!byIdentifier.has(key)) byIdentifier.set(key, idx);
    }
    if (typeof obj.name === 'string' && obj.name.trim()) {
      const key = obj.name.trim().toLowerCase();
      if (!byName.has(key)) byName.set(key, idx);
    }
  });

  const parentByIdx = new Map<number, number | null>();
  objects.forEach((obj, idx) => {
    const rawParent = typeof obj.parent === 'string' ? obj.parent.trim().toLowerCase() : '';
    if (!rawParent) {
      parentByIdx.set(idx, null);
      return;
    }
    const found = byIdentifier.get(rawParent) ?? byName.get(rawParent);
    if (found === undefined || found === idx) {
      parentByIdx.set(idx, null);
      return;
    }
    parentByIdx.set(idx, found);
  });

  // Cycle protection: break any ancestor cycle by promoting the item to root
  for (let idx = 0; idx < objects.length; idx++) {
    const seen = new Set<number>([idx]);
    let curr = parentByIdx.get(idx) ?? null;
    while (curr !== null) {
      if (seen.has(curr)) {
        parentByIdx.set(idx, null);
        break;
      }
      seen.add(curr);
      curr = parentByIdx.get(curr) ?? null;
    }
  }

  const nodes: HierarchyNode[] = objects.map((item, origIdx) => ({
    origIdx,
    item,
    parentIdx: parentByIdx.get(origIdx) ?? null,
    children: []
  }));

  const roots: HierarchyNode[] = [];
  for (const node of nodes) {
    if (node.parentIdx !== null && nodes[node.parentIdx]) {
      nodes[node.parentIdx].children.push(node);
    } else {
      roots.push(node);
    }
  }

  return { roots, parentByIdx };
}

function isDescendantOrSelf(
  candidateIdx: number,
  possibleAncestorIdx: number,
  parentByIdx: Map<number, number | null>
): boolean {
  let curr: number | null = candidateIdx;
  while (curr !== null) {
    if (curr === possibleAncestorIdx) return true;
    curr = parentByIdx.get(curr) ?? null;
  }
  return false;
}

function flattenHierarchyOrder(roots: HierarchyNode[]): number[] {
  const order: number[] = [];
  const visit = (list: HierarchyNode[]) => {
    for (const node of list) {
      order.push(node.origIdx);
      if (node.children.length > 0) visit(node.children);
    }
  };
  visit(roots);
  return order;
}

function countAllDescendants(node: HierarchyNode): number {
  let count = 0;
  for (const child of node.children) {
    count += 1 + countAllDescendants(child);
  }
  return count;
}

const AddFieldPopoverContent: React.FC<{
  existingKeys: Set<string>;
  schemaProps: Record<string, ResolvedHugoProperty>;
  onAdd: (key: string, starter: any) => void;
}> = ({ existingKeys, schemaProps, onAdd }) => {
  const [customKey, setCustomKey] = useState('');
  const [search, setSearch] = useState('');
  const { token } = theme.useToken();

  const suggestions = Object.entries(schemaProps)
    .filter(([k]) => !existingKeys.has(k))
    .filter(([k, prop]) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return k.toLowerCase().includes(q) || (prop.description || '').toLowerCase().includes(q);
    })
    .sort(([a], [b]) => a.localeCompare(b));

  const submitCustom = () => {
    const clean = customKey.trim();
    if (!clean || existingKeys.has(clean)) return;
    const match = schemaProps[clean];
    onAdd(clean, match ? getStarterValueForSchema(match) : '');
    setCustomKey('');
  };

  return (
    <Flex vertical gap={8} style={{ width: 240 }}>
      {Object.keys(schemaProps).length > 0 && (
        <>
          <Input
            size="small"
            allowClear
            placeholder="Search fields…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={{ maxHeight: 190, overflowY: 'auto' }}>
            {suggestions.length === 0 ? (
              <Text type="secondary" style={{ fontSize: 11, display: 'block', padding: '6px 2px' }}>
                No matching fields
              </Text>
            ) : (
              suggestions.map(([k, prop]) => (
                <div
                  key={k}
                  onClick={() => onAdd(k, getStarterValueForSchema(prop))}
                  className="flex items-center justify-between gap-2 px-2 py-1 cursor-pointer rounded hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Text code style={{ fontSize: 11 }}>
                    {k}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 10 }}>
                    {prop.type}
                  </Text>
                </div>
              ))
            )}
          </div>
          <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}` }} />
        </>
      )}
      <Flex gap={6}>
        <Input
          size="small"
          placeholder="Custom field key"
          value={customKey}
          onChange={(e) => setCustomKey(e.target.value)}
          onPressEnter={submitCustom}
          className="font-mono"
        />
        <Button size="small" type="primary" disabled={!customKey.trim()} onClick={submitCustom}>
          Add
        </Button>
      </Flex>
    </Flex>
  );
};

interface ConfigArrayNodeListProps {
  items: any[];
  itemSchemaProps?: Record<string, ResolvedHugoProperty>;
  onChange: (nextItems: any[]) => void;
}

export const ConfigArrayNodeList: React.FC<ConfigArrayNodeListProps> = ({
  items,
  itemSchemaProps = {},
  onChange
}) => {
  const { token } = theme.useToken();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    index: number;
    pos: 'before' | 'after' | 'inside';
  } | null>(null);
  const [armedHandleIndex, setArmedHandleIndex] = useState<number | null>(null);
  const [expandedSet, setExpandedSet] = useState<Set<number>>(() => new Set());
  const [openAddPopover, setOpenAddPopover] = useState<number | null>(null);

  const supportsHierarchy = useMemo(() => {
    if ('parent' in itemSchemaProps) return true;
    return items.some((it) => isPlainObject(it) && typeof it.parent === 'string' && it.parent.trim());
  }, [items, itemSchemaProps]);

  const { roots, parentByIdx } = useMemo(() => buildHierarchy(items), [items]);

  const toggleCollapse = (idx: number) => {
    setExpandedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const applyNewItemsAndMapExpanded = (
    nextItems: any[],
    orderMap: number[],
    extraExpandOrigIndices: number[] = []
  ) => {
    const nextExpanded = new Set<number>();
    orderMap.forEach((origIdx, newIdx) => {
      if (expandedSet.has(origIdx) || extraExpandOrigIndices.includes(origIdx)) {
        nextExpanded.add(newIdx);
      }
    });
    setExpandedSet(nextExpanded);
    onChange(nextItems);
  };

  const findSiblingList = (targetParentIdx: number | null, treeRoots: HierarchyNode[]): HierarchyNode[] => {
    if (targetParentIdx === null) return treeRoots;
    const search = (list: HierarchyNode[]): HierarchyNode[] | null => {
      for (const node of list) {
        if (node.origIdx === targetParentIdx) return node.children;
        const found = search(node.children);
        if (found) return found;
      }
      return null;
    };
    return search(treeRoots) || treeRoots;
  };

  const moveNode = (
    fromIdx: number,
    targetIdx: number,
    pos: 'before' | 'after' | 'inside'
  ) => {
    if (fromIdx === targetIdx) return;
    if (isDescendantOrSelf(targetIdx, fromIdx, parentByIdx)) return;

    const cloned = buildHierarchy(items);
    const allNodesMap = new Map<number, HierarchyNode>();
    const indexNodes = (list: HierarchyNode[]) => {
      for (const n of list) {
        allNodesMap.set(n.origIdx, n);
        indexNodes(n.children);
      }
    };
    indexNodes(cloned.roots);

    const movedNode = allNodesMap.get(fromIdx);
    const targetNode = allNodesMap.get(targetIdx);
    if (!movedNode || !targetNode) return;

    // Detach movedNode from its current sibling list
    const oldList = findSiblingList(movedNode.parentIdx, cloned.roots);
    const oldPos = oldList.findIndex((n) => n.origIdx === fromIdx);
    if (oldPos !== -1) oldList.splice(oldPos, 1);

    const newItems = items.map((it) => (isPlainObject(it) ? { ...it } : it));
    const movedObj = isPlainObject(newItems[fromIdx]) ? { ...newItems[fromIdx] } : newItems[fromIdx];
    const extraExpand: number[] = [];

    if (pos === 'inside') {
      // Reparent inside targetNode
      const targetObj = isPlainObject(newItems[targetIdx]) ? newItems[targetIdx] : {};
      const parentKey = getParentRefValue(targetObj);
      if (parentKey && isPlainObject(movedObj)) {
        movedObj.parent = parentKey;
        newItems[fromIdx] = movedObj;
        movedNode.parentIdx = targetIdx;
        targetNode.children.push(movedNode);
        extraExpand.push(targetIdx);
      } else {
        // Target has no identifier or name to reference; insert after as sibling
        const destList = findSiblingList(targetNode.parentIdx, cloned.roots);
        const destPos = destList.findIndex((n) => n.origIdx === targetIdx);
        destList.splice(destPos + 1, 0, movedNode);
      }
    } else {
      // Move as sibling before/after targetNode
      const destParentIdx = targetNode.parentIdx;
      if (supportsHierarchy && isPlainObject(movedObj)) {
        if (destParentIdx === null) {
          delete movedObj.parent;
        } else {
          const destParentObj = isPlainObject(newItems[destParentIdx]) ? newItems[destParentIdx] : {};
          const parentKey = getParentRefValue(destParentObj);
          if (parentKey) movedObj.parent = parentKey;
        }
        newItems[fromIdx] = movedObj;
      }
      movedNode.parentIdx = destParentIdx;
      const destList = findSiblingList(destParentIdx, cloned.roots);
      const destPos = destList.findIndex((n) => n.origIdx === targetIdx);
      destList.splice(pos === 'before' ? destPos : destPos + 1, 0, movedNode);
    }

    const orderMap = flattenHierarchyOrder(cloned.roots);
    const reorderedItems = orderMap.map((origIdx) => newItems[origIdx]);
    applyNewItemsAndMapExpanded(reorderedItems, orderMap, extraExpand);
  };

  const reorderSibling = (origIdx: number, delta: -1 | 1) => {
    const parentIdx = parentByIdx.get(origIdx) ?? null;
    const siblings = findSiblingList(parentIdx, roots);
    const posInSiblings = siblings.findIndex((n) => n.origIdx === origIdx);
    const swapPos = posInSiblings + delta;
    if (posInSiblings === -1 || swapPos < 0 || swapPos >= siblings.length) return;
    moveNode(origIdx, siblings[swapPos].origIdx, delta === -1 ? 'before' : 'after');
  };

  const handleDragStart = (e: React.DragEvent, origIdx: number) => {
    e.stopPropagation();
    setDragIndex(origIdx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(origIdx));
  };

  const handleDragOver = (e: React.DragEvent, origIdx: number) => {
    if (dragIndex === null || dragIndex === origIdx) return;
    if (isDescendantOrSelf(origIdx, dragIndex, parentByIdx)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);

    let pos: 'before' | 'after' | 'inside';
    if (supportsHierarchy && relY > 0.28 && relY < 0.72) {
      pos = 'inside';
    } else {
      pos = relY < 0.5 ? 'before' : 'after';
    }
    setDropTarget({ index: origIdx, pos });
  };

  const handleDrop = (e: React.DragEvent, origIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragIndex === null) return;
    const targetIdx = dropTarget?.index ?? origIdx;
    const pos = dropTarget?.pos ?? 'after';
    moveNode(dragIndex, targetIdx, pos);
    setDragIndex(null);
    setDropTarget(null);
    setArmedHandleIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDropTarget(null);
    setArmedHandleIndex(null);
  };

  const updateItem = (origIdx: number, nextItem: any) => {
    const next = items.map((it, i) => (i === origIdx ? nextItem : it));
    onChange(next);
  };

  const updateItemField = (origIdx: number, key: string, value: any) => {
    const current = isPlainObject(items[origIdx]) ? items[origIdx] : {};
    updateItem(origIdx, { ...current, [key]: value });
  };

  const removeItemField = (origIdx: number, key: string) => {
    const current = isPlainObject(items[origIdx]) ? { ...items[origIdx] } : {};
    delete current[key];
    updateItem(origIdx, current);
  };

  const removeItem = (origIdx: number) => {
    // Also remove nested descendants inside this parent so orphan sub-items aren't left behind
    const toRemove = new Set<number>([origIdx]);
    for (let i = 0; i < items.length; i++) {
      if (isDescendantOrSelf(i, origIdx, parentByIdx)) {
        toRemove.add(i);
      }
    }
    const remainingIndices = items.map((_, i) => i).filter((i) => !toRemove.has(i));
    const nextItems = remainingIndices.map((i) => items[i]);
    applyNewItemsAndMapExpanded(nextItems, remainingIndices);
  };

  const addItem = (parentOrigIdx: number | null = null) => {
    let starter: Record<string, any> = {};
    const templateObj = items.find((it) => isPlainObject(it));
    if (templateObj) {
      for (const [k, v] of Object.entries(templateObj)) {
        if (k === 'parent') continue;
        starter[k] = getEmptyStarterFromSibling(v);
      }
    } else if (Object.keys(itemSchemaProps).length > 0) {
      const firstKeys = Object.keys(itemSchemaProps)
        .filter((k) => k !== 'parent')
        .slice(0, 2);
      for (const k of firstKeys) {
        starter[k] = getStarterValueForSchema(itemSchemaProps[k]);
      }
    }

    const extraExpand: number[] = [items.length];
    if (parentOrigIdx !== null) {
      const parentObj = isPlainObject(items[parentOrigIdx]) ? items[parentOrigIdx] : {};
      const parentKey = getParentRefValue(parentObj);
      if (parentKey) starter.parent = parentKey;
      extraExpand.push(parentOrigIdx);
    }

    const nextItems = [...items, starter];
    const orderMap = nextItems.map((_, i) => i);
    applyNewItemsAndMapExpanded(nextItems, orderMap, extraExpand);
  };

  const renderFieldControl = (
    itemIdx: number,
    key: string,
    val: any,
    prop?: ResolvedHugoProperty
  ) => {
    if (isPlainObject(val)) {
      const entries = Object.entries(val);
      return (
        <div
          className="rounded px-2 py-1.5"
          style={{
            backgroundColor: token.colorBgContainer,
            border: `1px solid ${token.colorBorderSecondary}`
          }}
        >
          <Flex vertical gap={6}>
            {entries.map(([subK, subV]) => (
              <Flex key={subK} gap={6} align="center">
                <Text code style={{ fontSize: 11, flexShrink: 0 }}>
                  {subK}
                </Text>
                {typeof subV === 'boolean' ? (
                  <Switch
                    size="small"
                    checked={subV}
                    onChange={(checked) =>
                      updateItemField(itemIdx, key, { ...val, [subK]: checked })
                    }
                  />
                ) : typeof subV === 'number' ? (
                  <InputNumber
                    size="small"
                    value={subV}
                    style={{ flex: 1 }}
                    onChange={(n) => updateItemField(itemIdx, key, { ...val, [subK]: n ?? 0 })}
                  />
                ) : (
                  <Input
                    size="small"
                    value={subV === null || subV === undefined ? '' : String(subV)}
                    onChange={(e) =>
                      updateItemField(itemIdx, key, { ...val, [subK]: e.target.value })
                    }
                  />
                )}
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => {
                    const copy = { ...val };
                    delete copy[subK];
                    updateItemField(itemIdx, key, copy);
                  }}
                />
              </Flex>
            ))}
            <Popover
              trigger="click"
              placement="bottomLeft"
              content={
                <AddFieldPopoverContent
                  existingKeys={new Set(Object.keys(val))}
                  schemaProps={{}}
                  onAdd={(newKey, starter) =>
                    updateItemField(itemIdx, key, { ...val, [newKey]: starter })
                  }
                />
              }
            >
              <Button size="small" type="dashed" icon={<PlusOutlined />} style={{ alignSelf: 'flex-start' }}>
                Add key
              </Button>
            </Popover>
          </Flex>
        </div>
      );
    }

    if (Array.isArray(val)) {
      const hasNestedObj = val.some((x) => isPlainObject(x));
      if (hasNestedObj) {
        return (
          <ConfigArrayNodeList
            items={val}
            onChange={(nextArr) => updateItemField(itemIdx, key, nextArr)}
          />
        );
      }
      return (
        <Select
          size="small"
          mode="tags"
          style={{ width: '100%' }}
          tokenSeparators={[',']}
          value={val.map(String)}
          onChange={(vals: string[]) => updateItemField(itemIdx, key, vals)}
          placeholder="Add items…"
        />
      );
    }

    if (prop?.enumValues && prop.enumValues.length > 0) {
      return (
        <Select
          size="small"
          style={{ width: '100%' }}
          value={val}
          onChange={(next) => updateItemField(itemIdx, key, next)}
          options={prop.enumValues.map((opt) => ({ label: String(opt), value: opt }))}
        />
      );
    }

    if (typeof val === 'boolean' || prop?.type === 'boolean') {
      return (
        <Switch
          size="small"
          checked={Boolean(val)}
          onChange={(checked) => updateItemField(itemIdx, key, checked)}
        />
      );
    }

    if (typeof val === 'number' || prop?.type === 'integer' || prop?.type === 'number') {
      return (
        <InputNumber
          size="small"
          style={{ width: '100%' }}
          value={typeof val === 'number' ? val : Number(val) || 0}
          onChange={(next) => updateItemField(itemIdx, key, next ?? 0)}
        />
      );
    }

    return (
      <Input
        size="small"
        value={val === null || val === undefined ? '' : String(val)}
        onChange={(e) => updateItemField(itemIdx, key, e.target.value)}
        placeholder={prop?.description || key}
      />
    );
  };

  const renderNode = (
    node: HierarchyNode,
    siblingIndex: number,
    siblingCount: number,
    depth: number
  ): React.ReactNode => {
    const idx = node.origIdx;
    const item = node.item;
    const entries = Object.entries(item);
    const collapsed = !expandedSet.has(idx);
    const { primary, secondary } = getNodeTitle(item, idx);
    const descendantCount = countAllDescendants(node);
    const isDragging = dragIndex === idx;
    const showTopDrop = dropTarget?.index === idx && dropTarget.pos === 'before';
    const showBottomDrop = dropTarget?.index === idx && dropTarget.pos === 'after';
    const showInsideDrop = dropTarget?.index === idx && dropTarget.pos === 'inside';
    const canAddChild = supportsHierarchy && Boolean(getParentRefValue(item));

    return (
      <div
        key={idx}
        draggable={armedHandleIndex === idx}
        onDragStart={(e) => handleDragStart(e, idx)}
        onDragEnd={handleDragEnd}
        style={{
          backgroundColor: showInsideDrop
            ? token.colorPrimaryBg
            : depth === 0
            ? token.colorFillAlter
            : token.colorBgContainer,
          border: `1px solid ${showInsideDrop ? token.colorPrimary : token.colorBorderSecondary}`,
          borderTop: showTopDrop
            ? `2px solid ${token.colorPrimary}`
            : `1px solid ${showInsideDrop ? token.colorPrimary : token.colorBorderSecondary}`,
          borderBottom: showBottomDrop
            ? `2px solid ${token.colorPrimary}`
            : `1px solid ${showInsideDrop ? token.colorPrimary : token.colorBorderSecondary}`,
          borderRadius: token.borderRadiusSM,
          opacity: isDragging ? 0.5 : 1,
          transition: 'opacity 120ms ease, border-color 120ms ease, background-color 120ms ease'
        }}
      >
        {/* Node header */}
        <Flex
          justify="space-between"
          align="center"
          gap={6}
          onDragOver={(e) => handleDragOver(e, idx)}
          onDrop={(e) => handleDrop(e, idx)}
          className="px-2 py-0.5"
          style={{
            borderBottom: collapsed ? 'none' : `1px solid ${token.colorBorderSecondary}`
          }}
        >
          <Flex align="center" gap={4} className="min-w-0 flex-1">
            <span
              onPointerDown={() => setArmedHandleIndex(idx)}
              onPointerUp={() => setArmedHandleIndex(null)}
              onMouseLeave={() => {
                if (dragIndex === null) setArmedHandleIndex(null);
              }}
              title={
                supportsHierarchy
                  ? 'Drag to reorder (or drop onto an item to nest inside)'
                  : 'Drag to reorder'
              }
              style={{
                cursor: 'grab',
                color: token.colorTextTertiary,
                display: 'inline-flex',
                alignItems: 'center',
                padding: '1px',
                fontSize: 12
              }}
            >
              <HolderOutlined />
            </span>
            <button
              type="button"
              onClick={() => toggleCollapse(idx)}
              className="flex items-center gap-1.5 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer"
            >
              <span style={{ color: token.colorTextTertiary, fontSize: 9, display: 'inline-flex' }}>
                {collapsed ? <RightOutlined /> : <DownOutlined />}
              </span>
              <Text strong ellipsis style={{ fontSize: 12, lineHeight: '18px' }}>
                {primary}
              </Text>
              {secondary && (
                <Text type="secondary" ellipsis style={{ fontSize: 11, lineHeight: '18px' }}>
                  {secondary}
                </Text>
              )}
              {descendantCount > 0 && (
                <Tag
                  color="processing"
                  variant="filled"
                  style={{ margin: 0, fontSize: 10, lineHeight: '14px', padding: '0 4px', flexShrink: 0 }}
                >
                  {descendantCount} sub
                </Tag>
              )}
            </button>
          </Flex>

          <Space size={0} style={{ flexShrink: 0 }}>
            <Tooltip title="Move up">
              <Button
                size="small"
                type="text"
                icon={<ArrowUpOutlined style={{ fontSize: 10 }} />}
                disabled={siblingIndex === 0}
                onClick={() => reorderSibling(idx, -1)}
                aria-label="Move node up"
                style={{ height: 20, width: 20, minWidth: 20 }}
              />
            </Tooltip>
            <Tooltip title="Move down">
              <Button
                size="small"
                type="text"
                icon={<ArrowDownOutlined style={{ fontSize: 10 }} />}
                disabled={siblingIndex === siblingCount - 1}
                onClick={() => reorderSibling(idx, 1)}
                aria-label="Move node down"
                style={{ height: 20, width: 20, minWidth: 20 }}
              />
            </Tooltip>
            <Tooltip
              title={descendantCount > 0 ? `Remove item and ${descendantCount} sub-item(s)` : 'Remove item'}
            >
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                onClick={() => removeItem(idx)}
                aria-label="Remove item"
                style={{ height: 20, width: 20, minWidth: 20 }}
              />
            </Tooltip>
          </Space>
        </Flex>

        {/* Node body (fields + nested child nodes) */}
        {!collapsed && (
          <div className="px-2 py-1.5">
            {entries.length === 0 ? (
              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
                No fields yet.
              </Text>
            ) : (
              <Row gutter={[8, 4]}>
                {entries.map(([key, val]) => {
                  const prop = itemSchemaProps[key];
                  const isWide = isPlainObject(val) || Array.isArray(val);
                  return (
                    <Col xs={24} sm={isWide ? 24 : 12} lg={isWide ? 24 : 8} key={key}>
                      <Flex vertical gap={1}>
                        <Flex justify="space-between" align="center" gap={2}>
                          <Space size={3} className="min-w-0">
                            <Text code style={{ fontSize: 10, lineHeight: '14px', padding: '0 3px' }}>
                              {key}
                            </Text>
                            {prop?.description && (
                              <Tooltip title={prop.description}>
                                <InfoCircleOutlined
                                  style={{ color: token.colorTextTertiary, fontSize: 10 }}
                                />
                              </Tooltip>
                            )}
                          </Space>
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined style={{ fontSize: 10 }} />}
                            onClick={() => removeItemField(idx, key)}
                            aria-label={`Remove field ${key}`}
                            style={{ height: 16, width: 16, minWidth: 16 }}
                          />
                        </Flex>
                        {renderFieldControl(idx, key, val, prop)}
                      </Flex>
                    </Col>
                  );
                })}
              </Row>
            )}

            <Flex gap={6} wrap style={{ marginTop: 4 }}>
              <Popover
                open={openAddPopover === idx}
                onOpenChange={(open) => setOpenAddPopover(open ? idx : null)}
                trigger="click"
                placement="bottomLeft"
                content={
                  <AddFieldPopoverContent
                    existingKeys={new Set(Object.keys(item))}
                    schemaProps={itemSchemaProps}
                    onAdd={(newKey, starter) => {
                      updateItemField(idx, newKey, starter);
                      setOpenAddPopover(null);
                    }}
                  />
                }
              >
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  style={{ height: 22, fontSize: 11, padding: '0 8px' }}
                >
                  Add field
                </Button>
              </Popover>
              {canAddChild && (
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => addItem(idx)}
                  style={{ height: 22, fontSize: 11, padding: '0 8px' }}
                >
                  Add sub-item
                </Button>
              )}
            </Flex>

            {node.children.length > 0 && (
              <div
                style={{
                  marginTop: 8,
                  marginLeft: 6,
                  paddingLeft: 10,
                  borderLeft: `2px solid ${token.colorBorderSecondary}`
                }}
              >
                <Text
                  type="secondary"
                  style={{ fontSize: 10, display: 'block', marginBottom: 4 }}
                >
                  Sub-items ({node.children.length})
                </Text>
                <Flex vertical gap={4}>
                  {node.children.map((child, childIdx) =>
                    renderNode(child, childIdx, node.children.length, depth + 1)
                  )}
                </Flex>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Flex vertical gap={4} className="w-full min-w-0">
      {roots.map((rootNode, rootIdx) => renderNode(rootNode, rootIdx, roots.length, 0))}

      <div>
        <Button
          size="small"
          type="dashed"
          icon={<PlusOutlined />}
          onClick={() => addItem(null)}
          style={{ height: 24, fontSize: 12 }}
        >
          Add item
        </Button>
      </div>
    </Flex>
  );
};

export const EmptyObjectNode: React.FC<{
  onAddKey: (key: string, starter: any) => void;
}> = ({ onAddKey }) => {
  const { token } = theme.useToken();
  const [open, setOpen] = useState(false);

  return (
    <div
      className="px-3 py-2 rounded"
      style={{
        backgroundColor: token.colorFillAlter,
        border: `1px dashed ${token.colorBorder}`
      }}
    >
      <Flex justify="space-between" align="center" gap={8}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Empty object
        </Text>
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="click"
          placement="bottomRight"
          content={
            <AddFieldPopoverContent
              existingKeys={new Set()}
              schemaProps={{}}
              onAdd={(newKey, starter) => {
                onAddKey(newKey, starter);
                setOpen(false);
              }}
            />
          }
        >
          <Button size="small" type="dashed" icon={<PlusOutlined />}>
            Add key
          </Button>
        </Popover>
      </Flex>
    </div>
  );
};
