// Rendu Vulkan 1.3 de MaxyEngine (tranche 1). Licence MIT. L'interface est décrite dans include/maxy_rendu.h.
// Trois passes : ombre du soleil, objets et ciel en lumière réelle (RGBA16F), puis image finale (ACES, sRGB).
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#define _WIN32_WINNT 0x0A00
#define VK_NO_PROTOTYPES
#define VK_USE_PLATFORM_WIN32_KHR
#include <windows.h>
#include <vulkan/vulkan.h>
#include <cstdio>
#include <cstdarg>
#include <cstring>
#include <cstddef>
#include <string>
#include <vector>
#include "../include/maxy_rendu.h"
#include "shaders_spv.h"        // fabriqué par construire.mjs

static_assert(sizeof(MxrSommet) == 24 && sizeof(MxrInstance) == 64 && sizeof(MxrLot) == 16 && sizeof(MxrVue) == 224 && sizeof(MxrConfig) == 32 && sizeof(MxrTampons) == 24 && sizeof(MxrStats) == 48);
static_assert(offsetof(MxrInstance, couleur) == 48 && offsetof(MxrInstance, rugo_metal) == 60 && offsetof(MxrVue, camera) == 128 && offsetof(MxrStats, triangles) == 40);

#define FONCTIONS_GLOBALES(X) X(vkCreateInstance)
#define FONCTIONS_INSTANCE(X) X(vkDestroyInstance) X(vkEnumeratePhysicalDevices) X(vkGetPhysicalDeviceProperties) X(vkGetPhysicalDeviceFeatures2) X(vkGetPhysicalDeviceMemoryProperties) \
  X(vkGetPhysicalDeviceQueueFamilyProperties) X(vkCreateDevice) X(vkGetDeviceProcAddr) X(vkCreateWin32SurfaceKHR) X(vkDestroySurfaceKHR) X(vkGetPhysicalDeviceSurfaceSupportKHR) \
  X(vkGetPhysicalDeviceSurfaceCapabilitiesKHR) X(vkGetPhysicalDeviceSurfaceFormatsKHR) X(vkGetPhysicalDeviceSurfacePresentModesKHR) X(vkCreateDebugUtilsMessengerEXT) X(vkDestroyDebugUtilsMessengerEXT)
#define FONCTIONS_APPAREIL(X) X(vkDestroyDevice) X(vkGetDeviceQueue) X(vkDeviceWaitIdle) X(vkCreateSwapchainKHR) X(vkDestroySwapchainKHR) X(vkGetSwapchainImagesKHR) X(vkAcquireNextImageKHR) X(vkQueuePresentKHR) \
  X(vkCreateImageView) X(vkDestroyImageView) X(vkCreateImage) X(vkDestroyImage) X(vkGetImageMemoryRequirements) X(vkBindImageMemory) X(vkCreateBuffer) X(vkDestroyBuffer) X(vkGetBufferMemoryRequirements) \
  X(vkBindBufferMemory) X(vkAllocateMemory) X(vkFreeMemory) X(vkMapMemory) X(vkCreateCommandPool) X(vkDestroyCommandPool) X(vkAllocateCommandBuffers) X(vkResetCommandPool) X(vkBeginCommandBuffer) X(vkEndCommandBuffer) \
  X(vkQueueSubmit2) X(vkQueueWaitIdle) X(vkCreateFence) X(vkDestroyFence) X(vkWaitForFences) X(vkResetFences) X(vkCreateSemaphore) X(vkDestroySemaphore) X(vkCreateSampler) X(vkDestroySampler) \
  X(vkCreateDescriptorSetLayout) X(vkDestroyDescriptorSetLayout) X(vkCreateDescriptorPool) X(vkDestroyDescriptorPool) X(vkAllocateDescriptorSets) X(vkUpdateDescriptorSets) X(vkCreatePipelineLayout) X(vkDestroyPipelineLayout) \
  X(vkCreateGraphicsPipelines) X(vkDestroyPipeline) X(vkCreateShaderModule) X(vkDestroyShaderModule) X(vkCreateQueryPool) X(vkDestroyQueryPool) X(vkGetQueryPoolResults) X(vkCmdResetQueryPool) X(vkCmdWriteTimestamp2) \
  X(vkCmdPipelineBarrier2) X(vkCmdBeginRendering) X(vkCmdEndRendering) X(vkCmdBindPipeline) X(vkCmdBindDescriptorSets) X(vkCmdSetViewport) X(vkCmdSetScissor) X(vkCmdBindVertexBuffers) X(vkCmdBindIndexBuffer) \
  X(vkCmdDrawIndexed) X(vkCmdDraw) X(vkCmdCopyBuffer) X(vkCmdCopyImageToBuffer)
#define X(f) static PFN_##f f;
static PFN_vkGetInstanceProcAddr vkGetInstanceProcAddr;
FONCTIONS_GLOBALES(X) FONCTIONS_INSTANCE(X) FONCTIONS_APPAREIL(X)
#undef X

static std::string g_erreur;
static uint32_t g_defauts = 0;                       // messages des couches de validation
static bool echec(const char* f, ...) { char t[600]; va_list a; va_start(a, f); vsnprintf(t, sizeof t, f, a); va_end(a); g_erreur = t; return false; }
#define VK(appel) do { VkResult r_ = (appel); if (r_ != VK_SUCCESS) return echec("%s : erreur Vulkan %d", #appel, (int)r_); } while (0)

struct Tampon { VkBuffer b = VK_NULL_HANDLE; VkDeviceMemory m = VK_NULL_HANDLE; void* p = nullptr; VkDeviceSize taille = 0; };
struct Image { VkImage i = VK_NULL_HANDLE; VkDeviceMemory m = VK_NULL_HANDLE; VkImageView v = VK_NULL_HANDLE; };
struct Maillage { uint32_t premier_indice, n_indices; int32_t base; };
struct EnVol { VkCommandPool pool = VK_NULL_HANDLE; VkCommandBuffer cmd = VK_NULL_HANDLE; VkFence fini = VK_NULL_HANDLE; VkSemaphore prete = VK_NULL_HANDLE; Tampon vue, instances, visibles; VkDescriptorSet jeu = VK_NULL_HANDLE; VkQueryPool temps = VK_NULL_HANDLE; bool mesure = false; uint32_t dessins = 0; uint64_t triangles = 0; };

struct MxrRendu {
  MxrConfig c{}; HWND fenetre = nullptr; bool fermer = false; HMODULE dll = nullptr;
  VkInstance instance = VK_NULL_HANDLE; VkDebugUtilsMessengerEXT messager = VK_NULL_HANDLE; VkSurfaceKHR surface = VK_NULL_HANDLE; VkPhysicalDevice carte = VK_NULL_HANDLE; VkDevice d = VK_NULL_HANDLE; VkQueue file = VK_NULL_HANDLE; uint32_t famille = 0;
  VkPhysicalDeviceProperties prop{}; VkPhysicalDeviceMemoryProperties mem{};
  VkSwapchainKHR chaine = VK_NULL_HANDLE; VkFormat format = VK_FORMAT_B8G8R8A8_UNORM; VkExtent2D taille{}; std::vector<VkImage> images; std::vector<VkImageView> vues; std::vector<VkSemaphore> dessinees; uint32_t courante = 0;
  Image lumiere, profondeur, ombre; VkSampler lisse = VK_NULL_HANDLE, compare = VK_NULL_HANDLE;
  VkDescriptorSetLayout disposition = VK_NULL_HANDLE; VkDescriptorPool jeux = VK_NULL_HANDLE; VkPipelineLayout plan = VK_NULL_HANDLE; VkPipeline p_ombre = VK_NULL_HANDLE, p_objet = VK_NULL_HANDLE, p_ciel = VK_NULL_HANDLE, p_image = VK_NULL_HANDLE;
  EnVol vol[MXR_IMAGES_EN_VOL]; uint32_t n = 0; bool ouverte = false;
  Tampon sommets, indices; uint32_t n_sommets = 0, n_indices = 0; std::vector<Maillage> maillages;
  MxrStats stats{}; double attente = 0; std::string capture; Tampon lecture; double tic = 0;
};
static const VkDeviceSize MAX_SOMMETS = 4u << 20, MAX_INDICES = 16u << 20;
static double maintenant() { static LARGE_INTEGER f = [] { LARGE_INTEGER x; QueryPerformanceFrequency(&x); return x; }(); LARGE_INTEGER t; QueryPerformanceCounter(&t); return t.QuadPart * 1000.0 / f.QuadPart; }

static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
  auto* r = (MxrRendu*)GetWindowLongPtrW(h, GWLP_USERDATA);
  if (r && (m == WM_CLOSE || (m == WM_KEYDOWN && w == VK_ESCAPE))) { r->fermer = true; return 0; }
  return DefWindowProcW(h, m, w, l);
}
static VKAPI_ATTR VkBool32 VKAPI_CALL message(VkDebugUtilsMessageSeverityFlagBitsEXT, VkDebugUtilsMessageTypeFlagsEXT, const VkDebugUtilsMessengerCallbackDataEXT* d, void*) { g_defauts++; fprintf(stderr, "[validation] %s\n", d->pMessage); return VK_FALSE; }

static bool memoire(MxrRendu* r, VkMemoryRequirements q, VkMemoryPropertyFlags voulu, VkMemoryPropertyFlags minimum, VkDeviceMemory* m) {
  for (VkMemoryPropertyFlags f : { voulu, minimum }) for (uint32_t i = 0; i < r->mem.memoryTypeCount; i++) if ((q.memoryTypeBits >> i & 1) && (r->mem.memoryTypes[i].propertyFlags & f) == f) {
    VkMemoryAllocateInfo a{ VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, nullptr, q.size, i };
    if (vkAllocateMemory(r->d, &a, nullptr, m) == VK_SUCCESS) return true;
  }
  return echec("plus de mémoire graphique (%llu Mo demandés)", (unsigned long long)(q.size >> 20));
}
static const VkMemoryPropertyFlags LOCALE = VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, VISIBLE = VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
static bool tampon(MxrRendu* r, Tampon* t, VkDeviceSize taille, VkBufferUsageFlags usage, VkMemoryPropertyFlags voulu, VkMemoryPropertyFlags minimum) {
  VkBufferCreateInfo b{ VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO }; b.size = taille; b.usage = usage; VK(vkCreateBuffer(r->d, &b, nullptr, &t->b)); t->taille = taille;
  VkMemoryRequirements q; vkGetBufferMemoryRequirements(r->d, t->b, &q); if (!memoire(r, q, voulu, minimum, &t->m)) return false;
  VK(vkBindBufferMemory(r->d, t->b, t->m, 0)); if (minimum & VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT) VK(vkMapMemory(r->d, t->m, 0, VK_WHOLE_SIZE, 0, &t->p)); return true;
}
static void libere(MxrRendu* r, Tampon* t) { if (t->b) vkDestroyBuffer(r->d, t->b, nullptr); if (t->m) vkFreeMemory(r->d, t->m, nullptr); *t = {}; }
static void libere(MxrRendu* r, Image* t) { if (t->v) vkDestroyImageView(r->d, t->v, nullptr); if (t->i) vkDestroyImage(r->d, t->i, nullptr); if (t->m) vkFreeMemory(r->d, t->m, nullptr); *t = {}; }
static bool vue_image(MxrRendu* r, VkImage i, VkFormat f, VkImageAspectFlags a, VkImageView* v) { VkImageViewCreateInfo c{ VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO }; c.image = i; c.viewType = VK_IMAGE_VIEW_TYPE_2D; c.format = f; c.subresourceRange = { a, 0, 1, 0, 1 }; VK(vkCreateImageView(r->d, &c, nullptr, v)); return true; }
static bool image(MxrRendu* r, Image* t, VkFormat f, uint32_t l, uint32_t h, VkImageUsageFlags u, VkImageAspectFlags a) {
  VkImageCreateInfo c{ VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO }; c.imageType = VK_IMAGE_TYPE_2D; c.format = f; c.extent = { l, h, 1 }; c.mipLevels = c.arrayLayers = 1; c.samples = VK_SAMPLE_COUNT_1_BIT; c.usage = u; VK(vkCreateImage(r->d, &c, nullptr, &t->i));
  VkMemoryRequirements q; vkGetImageMemoryRequirements(r->d, t->i, &q); if (!memoire(r, q, LOCALE, LOCALE, &t->m)) return false; VK(vkBindImageMemory(r->d, t->i, t->m, 0)); return vue_image(r, t->i, f, a, &t->v);
}
static void barriere(VkCommandBuffer cmd, VkImage i, VkImageAspectFlags a, VkImageLayout de, VkImageLayout vers, VkPipelineStageFlags2 e0, VkAccessFlags2 a0, VkPipelineStageFlags2 e1, VkAccessFlags2 a1) {
  VkImageMemoryBarrier2 b{ VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER_2, nullptr, e0, a0, e1, a1, de, vers, VK_QUEUE_FAMILY_IGNORED, VK_QUEUE_FAMILY_IGNORED, i, { a, 0, 1, 0, 1 } };
  VkDependencyInfo d{ VK_STRUCTURE_TYPE_DEPENDENCY_INFO }; d.imageMemoryBarrierCount = 1; d.pImageMemoryBarriers = &b; vkCmdPipelineBarrier2(cmd, &d);
}

static bool ouvrir_vulkan(MxrRendu* r) {
  r->dll = LoadLibraryW(L"vulkan-1.dll"); if (!r->dll) return echec("vulkan-1.dll absent : le pilote de la carte graphique ne propose pas Vulkan");
  vkGetInstanceProcAddr = (PFN_vkGetInstanceProcAddr)(void*)GetProcAddress(r->dll, "vkGetInstanceProcAddr");
#define X(f) f = (PFN_##f)vkGetInstanceProcAddr(nullptr, #f);
  FONCTIONS_GLOBALES(X)
#undef X
  VkApplicationInfo app{ VK_STRUCTURE_TYPE_APPLICATION_INFO }; app.pApplicationName = app.pEngineName = "MaxyEngine"; app.apiVersion = VK_API_VERSION_1_3;
  const char* ext[] = { VK_KHR_SURFACE_EXTENSION_NAME, VK_KHR_WIN32_SURFACE_EXTENSION_NAME, VK_EXT_DEBUG_UTILS_EXTENSION_NAME }; const char* couche[] = { "VK_LAYER_KHRONOS_validation" };
  VkInstanceCreateInfo ci{ VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO }; ci.pApplicationInfo = &app; ci.enabledExtensionCount = r->c.validation ? 3 : 2; ci.ppEnabledExtensionNames = ext; ci.enabledLayerCount = r->c.validation ? 1 : 0; ci.ppEnabledLayerNames = couche;
  VK(vkCreateInstance(&ci, nullptr, &r->instance));
#define X(f) f = (PFN_##f)vkGetInstanceProcAddr(r->instance, #f);
  FONCTIONS_INSTANCE(X)
#undef X
  if (r->c.validation) { VkDebugUtilsMessengerCreateInfoEXT m{ VK_STRUCTURE_TYPE_DEBUG_UTILS_MESSENGER_CREATE_INFO_EXT }; m.messageSeverity = VK_DEBUG_UTILS_MESSAGE_SEVERITY_WARNING_BIT_EXT | VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT; m.messageType = VK_DEBUG_UTILS_MESSAGE_TYPE_VALIDATION_BIT_EXT; m.pfnUserCallback = message; VK(vkCreateDebugUtilsMessengerEXT(r->instance, &m, nullptr, &r->messager)); }
  VkWin32SurfaceCreateInfoKHR s{ VK_STRUCTURE_TYPE_WIN32_SURFACE_CREATE_INFO_KHR }; s.hinstance = GetModuleHandleW(nullptr); s.hwnd = r->fenetre; VK(vkCreateWin32SurfaceKHR(r->instance, &s, nullptr, &r->surface));

  uint32_t n = 0; vkEnumeratePhysicalDevices(r->instance, &n, nullptr); std::vector<VkPhysicalDevice> cartes(n); vkEnumeratePhysicalDevices(r->instance, &n, cartes.data());
  int meilleur = -1;
  for (auto c : cartes) {
    VkPhysicalDeviceProperties p; vkGetPhysicalDeviceProperties(c, &p); if (p.apiVersion < VK_API_VERSION_1_3) continue;
    VkPhysicalDeviceVulkan13Features f13{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES }; VkPhysicalDeviceFeatures2 f2{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, &f13 }; vkGetPhysicalDeviceFeatures2(c, &f2); if (!f13.dynamicRendering || !f13.synchronization2) continue;
    uint32_t q = 0; vkGetPhysicalDeviceQueueFamilyProperties(c, &q, nullptr); std::vector<VkQueueFamilyProperties> fam(q); vkGetPhysicalDeviceQueueFamilyProperties(c, &q, fam.data());
    for (uint32_t i = 0; i < q; i++) { VkBool32 ok = VK_FALSE; vkGetPhysicalDeviceSurfaceSupportKHR(c, i, r->surface, &ok); if (!ok || !(fam[i].queueFlags & VK_QUEUE_GRAPHICS_BIT)) continue;
      int note = p.deviceType == VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? 3 : p.deviceType == VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU ? 2 : 1; if (note > meilleur) { meilleur = note; r->carte = c; r->famille = i; r->prop = p; } break; }
  }
  if (meilleur < 0) return echec("aucune carte graphique compatible Vulkan 1.3");
  vkGetPhysicalDeviceMemoryProperties(r->carte, &r->mem);
  float un = 1; VkDeviceQueueCreateInfo q{ VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO }; q.queueFamilyIndex = r->famille; q.queueCount = 1; q.pQueuePriorities = &un;
  VkPhysicalDeviceVulkan13Features f13{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES }; f13.dynamicRendering = f13.synchronization2 = VK_TRUE;
  VkPhysicalDeviceFeatures2 f2{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, &f13 }; f2.features.depthClamp = VK_TRUE;
  const char* dext[] = { VK_KHR_SWAPCHAIN_EXTENSION_NAME }; VkDeviceCreateInfo d{ VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, &f2 }; d.queueCreateInfoCount = 1; d.pQueueCreateInfos = &q; d.enabledExtensionCount = 1; d.ppEnabledExtensionNames = dext;
  VK(vkCreateDevice(r->carte, &d, nullptr, &r->d));
#define X(f) f = (PFN_##f)vkGetDeviceProcAddr(r->d, #f);
  FONCTIONS_APPAREIL(X)
#undef X
  vkGetDeviceQueue(r->d, r->famille, 0, &r->file); return true;
}
static bool ouvrir_chaine(MxrRendu* r) {
  VkSurfaceCapabilitiesKHR cap; VK(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(r->carte, r->surface, &cap)); r->taille = cap.currentExtent;
  uint32_t n = 0; vkGetPhysicalDeviceSurfaceFormatsKHR(r->carte, r->surface, &n, nullptr); std::vector<VkSurfaceFormatKHR> f(n); vkGetPhysicalDeviceSurfaceFormatsKHR(r->carte, r->surface, &n, f.data());
  VkSurfaceFormatKHR choix = f[0]; for (auto& x : f) if (x.format == VK_FORMAT_B8G8R8A8_UNORM && x.colorSpace == VK_COLOR_SPACE_SRGB_NONLINEAR_KHR) choix = x; r->format = choix.format;
  vkGetPhysicalDeviceSurfacePresentModesKHR(r->carte, r->surface, &n, nullptr); std::vector<VkPresentModeKHR> m(n); vkGetPhysicalDeviceSurfacePresentModesKHR(r->carte, r->surface, &n, m.data());
  VkPresentModeKHR mode = VK_PRESENT_MODE_FIFO_KHR; if (!r->c.synchro) for (auto x : m) { if (x == VK_PRESENT_MODE_IMMEDIATE_KHR) { mode = x; break; } if (x == VK_PRESENT_MODE_MAILBOX_KHR) mode = x; }
  VkSwapchainCreateInfoKHR c{ VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR }; c.surface = r->surface; c.minImageCount = cap.minImageCount + 1; if (cap.maxImageCount && c.minImageCount > cap.maxImageCount) c.minImageCount = cap.maxImageCount;
  c.imageFormat = choix.format; c.imageColorSpace = choix.colorSpace; c.imageExtent = r->taille; c.imageArrayLayers = 1; c.imageUsage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT; c.preTransform = cap.currentTransform; c.compositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR; c.presentMode = mode; c.clipped = VK_TRUE;
  VK(vkCreateSwapchainKHR(r->d, &c, nullptr, &r->chaine));
  vkGetSwapchainImagesKHR(r->d, r->chaine, &n, nullptr); r->images.resize(n); vkGetSwapchainImagesKHR(r->d, r->chaine, &n, r->images.data()); r->vues.resize(n); r->dessinees.resize(n);
  for (uint32_t i = 0; i < n; i++) { if (!vue_image(r, r->images[i], r->format, VK_IMAGE_ASPECT_COLOR_BIT, &r->vues[i])) return false; VkSemaphoreCreateInfo s{ VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO }; VK(vkCreateSemaphore(r->d, &s, nullptr, &r->dessinees[i])); }
  return image(r, &r->lumiere, VK_FORMAT_R16G16B16A16_SFLOAT, r->taille.width, r->taille.height, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_COLOR_BIT)
    && image(r, &r->profondeur, VK_FORMAT_D32_SFLOAT, r->taille.width, r->taille.height, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT, VK_IMAGE_ASPECT_DEPTH_BIT)
    && image(r, &r->ombre, VK_FORMAT_D32_SFLOAT, r->c.ombre_taille, r->c.ombre_taille, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_DEPTH_BIT);
}
static bool module(MxrRendu* r, const uint32_t* code, size_t octets, VkShaderModule* m) { VkShaderModuleCreateInfo c{ VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO }; c.codeSize = octets; c.pCode = code; VK(vkCreateShaderModule(r->d, &c, nullptr, m)); return true; }
struct Recette { const uint32_t* vs; size_t nvs; const uint32_t* fs; size_t nfs; bool sommets, normales; VkFormat couleur, profondeur; VkCompareOp test; bool ecrit, serre; };
static bool pipeline(MxrRendu* r, const Recette& k, VkPipeline* p) {
  VkShaderModule v = VK_NULL_HANDLE, f = VK_NULL_HANDLE; if (!module(r, k.vs, k.nvs, &v)) return false; if (k.fs && !module(r, k.fs, k.nfs, &f)) return false;
  VkPipelineShaderStageCreateInfo e[2]{}; e[0] = { VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_VERTEX_BIT, v, "main", nullptr }; e[1] = { VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_FRAGMENT_BIT, f, "main", nullptr };
  VkVertexInputBindingDescription b{ 0, sizeof(MxrSommet), VK_VERTEX_INPUT_RATE_VERTEX }; VkVertexInputAttributeDescription a[2] = { { 0, 0, VK_FORMAT_R32G32B32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R32G32B32_SFLOAT, 12 } };
  VkPipelineVertexInputStateCreateInfo vi{ VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO }; if (k.sommets) { vi.vertexBindingDescriptionCount = 1; vi.pVertexBindingDescriptions = &b; vi.vertexAttributeDescriptionCount = k.normales ? 2 : 1; vi.pVertexAttributeDescriptions = a; }
  VkPipelineInputAssemblyStateCreateInfo ia{ VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO }; ia.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
  VkPipelineViewportStateCreateInfo vp{ VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO }; vp.viewportCount = vp.scissorCount = 1;
  VkPipelineRasterizationStateCreateInfo rs{ VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO }; rs.cullMode = k.sommets ? VK_CULL_MODE_BACK_BIT : VK_CULL_MODE_NONE; rs.frontFace = VK_FRONT_FACE_COUNTER_CLOCKWISE; rs.lineWidth = 1; rs.depthClampEnable = k.serre; if (k.serre) { rs.depthBiasEnable = VK_TRUE; rs.depthBiasSlopeFactor = 1.5f; }
  VkPipelineMultisampleStateCreateInfo ms{ VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO }; ms.rasterizationSamples = VK_SAMPLE_COUNT_1_BIT;
  VkPipelineDepthStencilStateCreateInfo ds{ VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO }; ds.depthTestEnable = k.profondeur != VK_FORMAT_UNDEFINED; ds.depthWriteEnable = k.ecrit; ds.depthCompareOp = k.test;
  VkPipelineColorBlendAttachmentState ca{}; ca.colorWriteMask = 15; VkPipelineColorBlendStateCreateInfo cb{ VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO }; cb.attachmentCount = k.couleur != VK_FORMAT_UNDEFINED; cb.pAttachments = &ca;
  VkDynamicState dy[] = { VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR }; VkPipelineDynamicStateCreateInfo dn{ VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO }; dn.dynamicStateCount = 2; dn.pDynamicStates = dy;
  VkPipelineRenderingCreateInfo rd{ VK_STRUCTURE_TYPE_PIPELINE_RENDERING_CREATE_INFO }; rd.colorAttachmentCount = cb.attachmentCount; rd.pColorAttachmentFormats = &k.couleur; rd.depthAttachmentFormat = k.profondeur;
  VkGraphicsPipelineCreateInfo c{ VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, &rd }; c.stageCount = k.fs ? 2 : 1; c.pStages = e; c.pVertexInputState = &vi; c.pInputAssemblyState = &ia; c.pViewportState = &vp; c.pRasterizationState = &rs; c.pMultisampleState = &ms; c.pDepthStencilState = &ds; c.pColorBlendState = &cb; c.pDynamicState = &dn; c.layout = r->plan;
  VkResult ok = vkCreateGraphicsPipelines(r->d, VK_NULL_HANDLE, 1, &c, nullptr, p); vkDestroyShaderModule(r->d, v, nullptr); if (f) vkDestroyShaderModule(r->d, f, nullptr);
  return ok == VK_SUCCESS || echec("pipeline refusé : erreur Vulkan %d", (int)ok);
}
static bool preparer(MxrRendu* r) {
  VkSamplerCreateInfo s{ VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO }; s.addressModeU = s.addressModeV = s.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE; VK(vkCreateSampler(r->d, &s, nullptr, &r->lisse));
  s.magFilter = s.minFilter = VK_FILTER_LINEAR; s.compareEnable = VK_TRUE; s.compareOp = VK_COMPARE_OP_LESS_OR_EQUAL; VK(vkCreateSampler(r->d, &s, nullptr, &r->compare));
  const VkShaderStageFlags VF = VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT;
  VkDescriptorSetLayoutBinding b[5] = { { 0, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 1, VF, nullptr }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VF, nullptr }, { 2, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VF, nullptr }, { 3, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VF, nullptr }, { 4, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VF, nullptr } };
  VkDescriptorSetLayoutCreateInfo l{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO }; l.bindingCount = 5; l.pBindings = b; VK(vkCreateDescriptorSetLayout(r->d, &l, nullptr, &r->disposition));
  VkPipelineLayoutCreateInfo pl{ VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO }; pl.setLayoutCount = 1; pl.pSetLayouts = &r->disposition; VK(vkCreatePipelineLayout(r->d, &pl, nullptr, &r->plan));
  VkDescriptorPoolSize ps[] = { { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 2 * MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 2 * MXR_IMAGES_EN_VOL } };
  VkDescriptorPoolCreateInfo dp{ VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO }; dp.maxSets = MXR_IMAGES_EN_VOL; dp.poolSizeCount = 3; dp.pPoolSizes = ps; VK(vkCreateDescriptorPool(r->d, &dp, nullptr, &r->jeux));
  if (!tampon(r, &r->sommets, MAX_SOMMETS * sizeof(MxrSommet), VK_BUFFER_USAGE_VERTEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, LOCALE, LOCALE) || !tampon(r, &r->indices, MAX_INDICES * 4, VK_BUFFER_USAGE_INDEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, LOCALE, LOCALE)) return false;
  for (auto& f : r->vol) {
    VkCommandPoolCreateInfo cp{ VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO }; cp.queueFamilyIndex = r->famille; VK(vkCreateCommandPool(r->d, &cp, nullptr, &f.pool));
    VkCommandBufferAllocateInfo ca{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO }; ca.commandPool = f.pool; ca.commandBufferCount = 1; VK(vkAllocateCommandBuffers(r->d, &ca, &f.cmd));
    VkFenceCreateInfo fc{ VK_STRUCTURE_TYPE_FENCE_CREATE_INFO }; fc.flags = VK_FENCE_CREATE_SIGNALED_BIT; VK(vkCreateFence(r->d, &fc, nullptr, &f.fini)); VkSemaphoreCreateInfo sc{ VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO }; VK(vkCreateSemaphore(r->d, &sc, nullptr, &f.prete));
    VkQueryPoolCreateInfo qp{ VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO }; qp.queryType = VK_QUERY_TYPE_TIMESTAMP; qp.queryCount = 3; VK(vkCreateQueryPool(r->d, &qp, nullptr, &f.temps));
    // Mémoire de la carte directement accessible au processeur si elle existe (ReBAR), sinon mémoire partagée
    if (!tampon(r, &f.vue, sizeof(MxrVue), VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE) || !tampon(r, &f.instances, (VkDeviceSize)r->c.max_objets * sizeof(MxrInstance), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE) || !tampon(r, &f.visibles, (VkDeviceSize)r->c.max_visibles * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE)) return false;
    VkDescriptorSetAllocateInfo da{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO }; da.descriptorPool = r->jeux; da.descriptorSetCount = 1; da.pSetLayouts = &r->disposition; VK(vkAllocateDescriptorSets(r->d, &da, &f.jeu));
    VkDescriptorBufferInfo bi[3] = { { f.vue.b, 0, VK_WHOLE_SIZE }, { f.instances.b, 0, VK_WHOLE_SIZE }, { f.visibles.b, 0, VK_WHOLE_SIZE } }; VkDescriptorImageInfo ii[2] = { { r->compare, r->ombre.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL }, { r->lisse, r->lumiere.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL } };
    VkWriteDescriptorSet w[5]{}; for (uint32_t i = 0; i < 5; i++) { w[i] = { VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET }; w[i].dstSet = f.jeu; w[i].dstBinding = i; w[i].descriptorCount = 1; w[i].descriptorType = b[i].descriptorType; if (i < 3) w[i].pBufferInfo = &bi[i]; else w[i].pImageInfo = &ii[i - 3]; }
    vkUpdateDescriptorSets(r->d, 5, w, 0, nullptr);
  }
  const VkFormat L = VK_FORMAT_R16G16B16A16_SFLOAT, P = VK_FORMAT_D32_SFLOAT, NON = VK_FORMAT_UNDEFINED;
#define S(x) x, sizeof(x)
  return pipeline(r, { S(spv_ombre_vert), nullptr, 0, true, false, NON, P, VK_COMPARE_OP_LESS, true, true }, &r->p_ombre) && pipeline(r, { S(spv_objet_vert), S(spv_objet_frag), true, true, L, P, VK_COMPARE_OP_GREATER, true, false }, &r->p_objet)
    && pipeline(r, { S(spv_plein_vert), S(spv_ciel_frag), false, false, L, P, VK_COMPARE_OP_EQUAL, false, false }, &r->p_ciel) && pipeline(r, { S(spv_plein_vert), S(spv_image_frag), false, false, r->format, NON, VK_COMPARE_OP_ALWAYS, false, false }, &r->p_image);
#undef S
}

extern "C" {
uint32_t mxr_version(void) { return MXR_VERSION; }
const char* mxr_erreur(void) { return g_erreur.c_str(); }
const char* mxr_carte(const MxrRendu* r) { return r->prop.deviceName; }

MxrRendu* mxr_creer(const MxrConfig* c) {
  g_erreur.clear(); g_defauts = 0; if (!c || !c->largeur || !c->hauteur || !c->max_objets || !c->max_visibles || !c->ombre_taille) { echec("réglages incomplets"); return nullptr; }
  auto* r = new MxrRendu; r->c = *c;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  WNDCLASSW k{}; k.lpfnWndProc = proc; k.hInstance = GetModuleHandleW(nullptr); k.lpszClassName = L"MaxyNatif"; k.hCursor = LoadCursorW(nullptr, IDC_ARROW); RegisterClassW(&k);
  r->fenetre = CreateWindowExW(0, k.lpszClassName, L"MaxyEngine natif", WS_POPUP | WS_VISIBLE, 0, 0, (int)c->largeur, (int)c->hauteur, nullptr, nullptr, k.hInstance, nullptr);
  if (!r->fenetre) { echec("la fenêtre n'a pas pu s'ouvrir"); delete r; return nullptr; } SetWindowLongPtrW(r->fenetre, GWLP_USERDATA, (LONG_PTR)r);
  if (!ouvrir_vulkan(r) || !ouvrir_chaine(r) || !preparer(r)) { std::string e = g_erreur; mxr_detruire(r); g_erreur = e; return nullptr; }
  return r;
}
void mxr_detruire(MxrRendu* r) {
  if (!r) return;
  if (r->d) {
    vkDeviceWaitIdle(r->d);
    for (auto& f : r->vol) { libere(r, &f.vue); libere(r, &f.instances); libere(r, &f.visibles); if (f.temps) vkDestroyQueryPool(r->d, f.temps, nullptr); if (f.prete) vkDestroySemaphore(r->d, f.prete, nullptr); if (f.fini) vkDestroyFence(r->d, f.fini, nullptr); if (f.pool) vkDestroyCommandPool(r->d, f.pool, nullptr); }
    for (auto p : { r->p_ombre, r->p_objet, r->p_ciel, r->p_image }) if (p) vkDestroyPipeline(r->d, p, nullptr);
    if (r->plan) vkDestroyPipelineLayout(r->d, r->plan, nullptr); if (r->jeux) vkDestroyDescriptorPool(r->d, r->jeux, nullptr); if (r->disposition) vkDestroyDescriptorSetLayout(r->d, r->disposition, nullptr);
    if (r->lisse) vkDestroySampler(r->d, r->lisse, nullptr); if (r->compare) vkDestroySampler(r->d, r->compare, nullptr);
    libere(r, &r->sommets); libere(r, &r->indices); libere(r, &r->lecture); libere(r, &r->lumiere); libere(r, &r->profondeur); libere(r, &r->ombre);
    for (auto s : r->dessinees) if (s) vkDestroySemaphore(r->d, s, nullptr); for (auto v : r->vues) if (v) vkDestroyImageView(r->d, v, nullptr); if (r->chaine) vkDestroySwapchainKHR(r->d, r->chaine, nullptr);
    vkDestroyDevice(r->d, nullptr);
  }
  if (r->surface) vkDestroySurfaceKHR(r->instance, r->surface, nullptr); if (r->messager) vkDestroyDebugUtilsMessengerEXT(r->instance, r->messager, nullptr); if (r->instance) vkDestroyInstance(r->instance, nullptr);
  if (r->fenetre) { SetWindowLongPtrW(r->fenetre, GWLP_USERDATA, 0); DestroyWindow(r->fenetre); } if (r->dll) FreeLibrary(r->dll);
  if (g_defauts) fprintf(stderr, "[validation] %u messages au total\n", g_defauts);
  delete r;
}

int32_t mxr_maillage(MxrRendu* r, const MxrSommet* s, uint32_t ns, const uint32_t* ix, uint32_t ni) {
  if (r->ouverte) { echec("mxr_maillage : pas pendant une image"); return -1; }
  if (!s || !ix || !ns || !ni || ni % 3) { echec("maillage vide ou incomplet"); return -1; }
  if (r->n_sommets + (uint64_t)ns > MAX_SOMMETS || r->n_indices + (uint64_t)ni > MAX_INDICES) { echec("trop de sommets"); return -1; }
  for (uint32_t i = 0; i < ni; i++) if (ix[i] >= ns) { echec("indice %u hors du maillage", ix[i]); return -1; }
  Tampon t; VkDeviceSize a = (VkDeviceSize)ns * sizeof(MxrSommet), b = (VkDeviceSize)ni * 4;
  auto envoyer = [&]() -> bool {
    if (!tampon(r, &t, a + b, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, VISIBLE, VISIBLE)) return false; memcpy(t.p, s, a); memcpy((char*)t.p + a, ix, b);
    VK(vkDeviceWaitIdle(r->d)); auto& f = r->vol[r->n]; VK(vkResetCommandPool(r->d, f.pool, 0)); VkCommandBufferBeginInfo bi{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO }; VK(vkBeginCommandBuffer(f.cmd, &bi));
    VkBufferCopy c1{ 0, r->n_sommets * (VkDeviceSize)sizeof(MxrSommet), a }, c2{ a, r->n_indices * (VkDeviceSize)4, b }; vkCmdCopyBuffer(f.cmd, t.b, r->sommets.b, 1, &c1); vkCmdCopyBuffer(f.cmd, t.b, r->indices.b, 1, &c2); VK(vkEndCommandBuffer(f.cmd));
    VkCommandBufferSubmitInfo ci{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_SUBMIT_INFO }; ci.commandBuffer = f.cmd; VkSubmitInfo2 su{ VK_STRUCTURE_TYPE_SUBMIT_INFO_2 }; su.commandBufferInfoCount = 1; su.pCommandBufferInfos = &ci; VK(vkQueueSubmit2(r->file, 1, &su, VK_NULL_HANDLE)); VK(vkQueueWaitIdle(r->file)); return true;
  };
  bool ok = envoyer(); libere(r, &t); if (!ok) return -1;
  r->maillages.push_back({ r->n_indices, ni, (int32_t)r->n_sommets }); r->n_sommets += ns; r->n_indices += ni; return (int32_t)r->maillages.size() - 1;
}

static bool commencer(MxrRendu* r, MxrTampons* t) {
  if (r->ouverte) return echec("mxr_commencer appelé deux fois de suite");
  MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); }
  auto& f = r->vol[r->n]; double t0 = maintenant(); VK(vkWaitForFences(r->d, 1, &f.fini, VK_TRUE, UINT64_MAX));
  if (f.mesure) { uint64_t q[3]; if (vkGetQueryPoolResults(r->d, f.temps, 0, 3, sizeof q, q, 8, VK_QUERY_RESULT_64_BIT) == VK_SUCCESS) { double k = r->prop.limits.timestampPeriod * 1e-6; r->stats.gpu_ombre_ms = (q[1] - q[0]) * k; r->stats.gpu_ms = (q[2] - q[0]) * k; r->stats.dessins = f.dessins; r->stats.triangles = f.triangles; } }
  VkResult ok = vkAcquireNextImageKHR(r->d, r->chaine, UINT64_MAX, f.prete, VK_NULL_HANDLE, &r->courante); if (ok != VK_SUCCESS && ok != VK_SUBOPTIMAL_KHR) return echec("image d'écran perdue : erreur Vulkan %d", (int)ok);
  r->attente = maintenant() - t0; VK(vkResetFences(r->d, 1, &f.fini)); VK(vkResetCommandPool(r->d, f.pool, 0));
  *t = { (MxrInstance*)f.instances.p, (uint32_t*)f.visibles.p, r->n, r->fermer }; r->ouverte = true; return true;
}
int32_t mxr_commencer(MxrRendu* r, MxrTampons* t) { return commencer(r, t) ? 0 : -1; }

static void lots(MxrRendu* r, EnVol& f, const MxrLot* l, uint32_t n, uint32_t passe) {
  for (uint32_t i = 0; i < n; i++) { if (l[i].passe != passe || !l[i].nombre) continue; const Maillage& m = r->maillages[l[i].maillage]; vkCmdDrawIndexed(f.cmd, m.n_indices, l[i].nombre, m.premier_indice, m.base, l[i].premier); f.dessins++; f.triangles += (uint64_t)m.n_indices / 3 * l[i].nombre; }
}
static bool finir(MxrRendu* r, const MxrVue* vue, const MxrLot* l, uint32_t n) {
  if (!r->ouverte) return echec("mxr_finir sans mxr_commencer");
  for (uint32_t i = 0; i < n; i++) if (l[i].maillage >= r->maillages.size() || (uint64_t)l[i].premier + l[i].nombre > r->c.max_visibles) return echec("lot %u hors limites", i);
  double t0 = maintenant(); auto& f = r->vol[r->n]; memcpy(f.vue.p, vue, sizeof *vue); f.dessins = 0; f.triangles = 0;
  VkCommandBufferBeginInfo b{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO }; b.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT; VK(vkBeginCommandBuffer(f.cmd, &b)); VkCommandBuffer cmd = f.cmd;
  vkCmdResetQueryPool(cmd, f.temps, 0, 3); vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_TOP_OF_PIPE_BIT, f.temps, 0);
  vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->plan, 0, 1, &f.jeu, 0, nullptr); VkDeviceSize zero = 0; vkCmdBindVertexBuffers(cmd, 0, 1, &r->sommets.b, &zero); vkCmdBindIndexBuffer(cmd, r->indices.b, 0, VK_INDEX_TYPE_UINT32);
  auto cadre = [&](uint32_t w, uint32_t h) { VkViewport v{ 0, 0, (float)w, (float)h, 0, 1 }; VkRect2D s{ { 0, 0 }, { w, h } }; vkCmdSetViewport(cmd, 0, 1, &v); vkCmdSetScissor(cmd, 0, 1, &s); };
  auto passe = [&](VkImageView coul, VkAttachmentLoadOp charge, VkImageView prof, float vide, bool garde, uint32_t w, uint32_t h) {
    VkRenderingAttachmentInfo c{ VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; c.imageView = coul; c.imageLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL; c.loadOp = charge; c.storeOp = VK_ATTACHMENT_STORE_OP_STORE;
    VkRenderingAttachmentInfo d{ VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; d.imageView = prof; d.imageLayout = VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_OPTIMAL; d.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR; d.storeOp = garde ? VK_ATTACHMENT_STORE_OP_STORE : VK_ATTACHMENT_STORE_OP_DONT_CARE; d.clearValue.depthStencil.depth = vide;
    VkRenderingInfo i{ VK_STRUCTURE_TYPE_RENDERING_INFO }; i.renderArea.extent = { w, h }; i.layerCount = 1; i.colorAttachmentCount = coul != VK_NULL_HANDLE; i.pColorAttachments = &c; if (prof) i.pDepthAttachment = &d; vkCmdBeginRendering(cmd, &i); cadre(w, h);
  };
  const auto C = VK_IMAGE_ASPECT_COLOR_BIT, P = VK_IMAGE_ASPECT_DEPTH_BIT; const auto RIEN = VK_IMAGE_LAYOUT_UNDEFINED, LU = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL, CO = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL, PR = VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_OPTIMAL;
  const VkPipelineStageFlags2 EP = VK_PIPELINE_STAGE_2_EARLY_FRAGMENT_TESTS_BIT | VK_PIPELINE_STAGE_2_LATE_FRAGMENT_TESTS_BIT, EF = VK_PIPELINE_STAGE_2_FRAGMENT_SHADER_BIT, EC = VK_PIPELINE_STAGE_2_COLOR_ATTACHMENT_OUTPUT_BIT;
  const VkAccessFlags2 AP = VK_ACCESS_2_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT | VK_ACCESS_2_DEPTH_STENCIL_ATTACHMENT_READ_BIT, AC = VK_ACCESS_2_COLOR_ATTACHMENT_WRITE_BIT, AL = VK_ACCESS_2_SHADER_SAMPLED_READ_BIT;

  barriere(cmd, r->ombre.i, P, RIEN, PR, EF, AL, EP, AP); passe(VK_NULL_HANDLE, VK_ATTACHMENT_LOAD_OP_DONT_CARE, r->ombre.v, 1, true, r->c.ombre_taille, r->c.ombre_taille);
  vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_ombre); lots(r, f, l, n, 1); vkCmdEndRendering(cmd); barriere(cmd, r->ombre.i, P, PR, LU, EP, AP, EF, AL); vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, 1);

  barriere(cmd, r->lumiere.i, C, RIEN, CO, EF, AL, EC, AC); barriere(cmd, r->profondeur.i, P, RIEN, PR, EP, AP, EP, AP); passe(r->lumiere.v, VK_ATTACHMENT_LOAD_OP_DONT_CARE, r->profondeur.v, 0, false, r->taille.width, r->taille.height);
  vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_objet); lots(r, f, l, n, 0); vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_ciel); vkCmdDraw(cmd, 3, 1, 0, 0); vkCmdEndRendering(cmd); barriere(cmd, r->lumiere.i, C, CO, LU, EC, AC, EF, AL);

  VkImage ecran = r->images[r->courante]; barriere(cmd, ecran, C, RIEN, CO, EC, 0, EC, AC); passe(r->vues[r->courante], VK_ATTACHMENT_LOAD_OP_DONT_CARE, VK_NULL_HANDLE, 0, false, r->taille.width, r->taille.height);
  vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_image); vkCmdDraw(cmd, 3, 1, 0, 0); vkCmdEndRendering(cmd);
  bool photo = !r->capture.empty(); const auto SRC = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, MONTRE = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
  if (photo) {
    if (!r->lecture.b && !tampon(r, &r->lecture, (VkDeviceSize)r->taille.width * r->taille.height * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT, VISIBLE | VK_MEMORY_PROPERTY_HOST_CACHED_BIT, VISIBLE)) return false;
    barriere(cmd, ecran, C, CO, SRC, EC, AC, VK_PIPELINE_STAGE_2_COPY_BIT, VK_ACCESS_2_TRANSFER_READ_BIT); VkBufferImageCopy c{}; c.imageSubresource = { C, 0, 0, 1 }; c.imageExtent = { r->taille.width, r->taille.height, 1 }; vkCmdCopyImageToBuffer(cmd, ecran, SRC, r->lecture.b, 1, &c);
    barriere(cmd, ecran, C, SRC, MONTRE, VK_PIPELINE_STAGE_2_COPY_BIT, 0, VK_PIPELINE_STAGE_2_NONE, 0);
  } else barriere(cmd, ecran, C, CO, MONTRE, EC, AC, VK_PIPELINE_STAGE_2_NONE, 0);
  vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, 2); VK(vkEndCommandBuffer(cmd));

  VkSemaphoreSubmitInfo a{ VK_STRUCTURE_TYPE_SEMAPHORE_SUBMIT_INFO }; a.semaphore = f.prete; a.stageMask = EC; VkSemaphoreSubmitInfo s = a; s.semaphore = r->dessinees[r->courante]; s.stageMask = VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT;
  VkCommandBufferSubmitInfo ci{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_SUBMIT_INFO }; ci.commandBuffer = cmd; VkSubmitInfo2 su{ VK_STRUCTURE_TYPE_SUBMIT_INFO_2 }; su.waitSemaphoreInfoCount = 1; su.pWaitSemaphoreInfos = &a; su.commandBufferInfoCount = 1; su.pCommandBufferInfos = &ci; su.signalSemaphoreInfoCount = 1; su.pSignalSemaphoreInfos = &s;
  VK(vkQueueSubmit2(r->file, 1, &su, f.fini)); f.mesure = true; r->stats.commandes_ms = maintenant() - t0;
  VkPresentInfoKHR p{ VK_STRUCTURE_TYPE_PRESENT_INFO_KHR }; p.waitSemaphoreCount = 1; p.pWaitSemaphores = &r->dessinees[r->courante]; p.swapchainCount = 1; p.pSwapchains = &r->chaine; p.pImageIndices = &r->courante; VkResult ok = vkQueuePresentKHR(r->file, &p); if (ok != VK_SUCCESS && ok != VK_SUBOPTIMAL_KHR) return echec("affichage refusé : erreur Vulkan %d", (int)ok);
  r->ouverte = false; r->stats.attente_ms = r->attente; r->n = (r->n + 1) % MXR_IMAGES_EN_VOL;
  if (photo) {
    VK(vkQueueWaitIdle(r->file)); uint32_t w = r->taille.width, h = r->taille.height; FILE* o = fopen(r->capture.c_str(), "wb"); if (!o) return echec("capture impossible : %s", r->capture.c_str());
    BITMAPFILEHEADER bf{}; BITMAPINFOHEADER bh{}; bf.bfType = 0x4d42; bf.bfOffBits = sizeof bf + sizeof bh; bf.bfSize = bf.bfOffBits + w * h * 4; bh.biSize = sizeof bh; bh.biWidth = (LONG)w; bh.biHeight = -(LONG)h; bh.biPlanes = 1; bh.biBitCount = 32;
    fwrite(&bf, sizeof bf, 1, o); fwrite(&bh, sizeof bh, 1, o); fwrite(r->lecture.p, 4, (size_t)w * h, o); fclose(o); r->capture.clear();
  }
  return true;
}
int32_t mxr_finir(MxrRendu* r, const MxrVue* vue, const MxrLot* l, uint32_t n) { return finir(r, vue, l, n) ? 0 : -1; }
void mxr_stats(const MxrRendu* r, MxrStats* s) { *s = r->stats; }
int32_t mxr_capture(MxrRendu* r, const char* f) { if (!f || !*f) return -1; r->capture = f; return 0; }
}
