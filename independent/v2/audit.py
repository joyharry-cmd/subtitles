"""Audit canonical independent subtitle inputs and catalog authorization."""
import csv
from build import HERE, timeline
from ingest import catalog


def main():
    rows = []
    for resource, (spec, film, allowed) in catalog().items():
        if film:
            timeline(film['timeline'], film['captions'], film['slug'])
            status = '已构建'
        elif allowed:
            status = '缺规范字幕及同版 Master/VOD'
        else:
            status = '隔离，禁止发布或缺授权'
        rows.append([spec['slug'], resource, spec['language'], film['segment'] if film else '',
                     len(film['captions']) if film else '', status])

    with (HERE/'audit.csv').open('w', encoding='utf-8', newline='') as file:
        writer = csv.writer(file, lineterminator='\n')
        writer.writerow(['影片', '资源', '语言', '文件前缀', '编号段数', '状态'])
        writer.writerows(rows)
    print(len(rows), 'configs', len({r[1].split('_A')[1] for r in rows}), 'assets',
          sum(r[4] for r in rows if r[4] != ''), 'canonical segments')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Validation requires normal Python mode')
    main()
