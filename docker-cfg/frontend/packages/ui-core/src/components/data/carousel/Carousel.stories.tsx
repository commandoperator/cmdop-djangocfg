import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  Button,
  type CarouselApi,
  Card,
  CardContent,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Data/Carousel',
  tags: ['autodocs'],
} satisfies Meta;

export default meta;

type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <Carousel className="w-[480px]">
      <CarouselContent>
        {Array.from({ length: 5 }).map((_, i) => (
          <CarouselItem key={i}>
            <Card>
              <CardContent className="flex aspect-[16/9] items-center justify-center text-3xl font-semibold">
                {i + 1}
              </CardContent>
            </Card>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  ),
};

export const Wide: Story = {
  render: () => (
    <Carousel className="w-[640px]">
      <CarouselContent>
        {Array.from({ length: 3 }).map((_, i) => (
          <CarouselItem key={i}>
            <Card>
              <CardContent className="flex aspect-video items-center justify-center bg-muted text-3xl font-semibold">
                Slide {i + 1}
              </CardContent>
            </Card>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  ),
};

export const WithImages: Story = {
  render: () => (
    <Carousel className="w-[480px]">
      <CarouselContent>
        {[
          '/workbench/img/photo-3e5f5fb4.svg',
          '/workbench/img/photo-62cfab50.svg',
          '/workbench/img/photo-2e0884cb.svg',
        ].map((src, i) => (
          <CarouselItem key={i}>
            <div className="aspect-video overflow-hidden rounded-lg">
              <img
                src={src}
                alt={`Slide ${i + 1}`}
                className="h-full w-full object-cover"
              />
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  ),
};

export const Loop: Story = {
  render: () => (
    <Carousel className="w-[480px]" opts={{ loop: true }}>
      <CarouselContent>
        {Array.from({ length: 5 }).map((_, i) => (
          <CarouselItem key={i}>
            <Card>
              <CardContent className="flex aspect-[16/9] items-center justify-center text-3xl font-semibold">
                {i + 1}
              </CardContent>
            </Card>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  ),
};

export const MultiPerView: Story = {
  render: () => (
    <Carousel
      className="w-[640px]"
      opts={{ align: 'start' }}
    >
      <CarouselContent>
        {Array.from({ length: 9 }).map((_, i) => (
          <CarouselItem key={i} className="basis-1/3">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center text-2xl font-semibold">
                {i + 1}
              </CardContent>
            </Card>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  ),
};

/**
 * The host for `Safety`: a parent that re-renders with new literals (`opts`), a caption field inside the carousel and
 * a switch that unmounts it. The status line reads the slide from the carousel API.
 */
function SafetyHost() {
  const [api, setApi] = useState<CarouselApi>();
  const [slide, setSlide] = useState(0);
  const [renders, setRenders] = useState(0);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (!api) return;
    const onSelect = () => setSlide(api.selectedScrollSnap());
    onSelect();
    api.on('select', onSelect);
    return () => {
      api.off('select', onSelect);
    };
  }, [api]);

  return (
    <div className="space-y-3 px-14">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setRenders((n) => n + 1)}>
          Re-render ({renders})
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShown((v) => !v)}>
          {shown ? 'Unmount' : 'Mount'}
        </Button>
        <span role="status">Slide {slide + 1} of 5</span>
      </div>
      {shown && (
        <Carousel className="w-[480px]" opts={{ align: 'start' }} setApi={setApi} aria-label="Photos">
          <CarouselContent>
            {Array.from({ length: 5 }).map((_, i) => (
              <CarouselItem key={i}>
                <Card>
                  <CardContent className="flex aspect-[16/9] items-center justify-center text-3xl font-semibold">
                    {i + 1}
                  </CardContent>
                </Card>
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
          <input aria-label="Caption" defaultValue="Sunset" className="mt-2 w-full rounded border px-2 py-1" />
        </Carousel>
      )}
    </div>
  );
}

/**
 * Safety (complex-components plan, step 4): buttons and arrow keys move one slide; a parent re-render with new
 * `opts` literals keeps the slide; arrows typed in a field inside the carousel move the caret, not the slide; unmount
 * leaves no late update behind (the console gate fails on one).
 */
export const Safety: Story = {
  render: () => <SafetyHost />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent('Slide 1 of 5'));

    const next = canvas.getByRole('button', { name: /next/i });
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await waitFor(() => expect(status).toHaveTextContent('Slide 2 of 5'));

    // Focus stays on "Next": the arrows move exactly one slide each.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(status).toHaveTextContent('Slide 3 of 5'));
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(status).toHaveTextContent('Slide 2 of 5'));

    // The parent re-renders with a new `opts` object: the carousel keeps its place.
    await userEvent.click(canvas.getByRole('button', { name: /Re-render/ }));
    await userEvent.click(canvas.getByRole('button', { name: /Re-render/ }));
    await expect(status).toHaveTextContent('Slide 2 of 5');

    // Arrows in the caption field belong to the field.
    const caption = canvas.getByRole('textbox', { name: 'Caption' }) as HTMLInputElement;
    await userEvent.click(caption);
    caption.setSelectionRange(6, 6);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(caption.selectionStart).toBe(4);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(status).toHaveTextContent('Slide 2 of 5');

    // Unmount mid-way: no late state update, no error.
    await userEvent.click(next);
    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await expect(canvas.queryByRole('region', { name: 'Photos' })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await waitFor(() => expect(canvas.getByRole('region', { name: 'Photos' })).toBeInTheDocument());
  },
};
